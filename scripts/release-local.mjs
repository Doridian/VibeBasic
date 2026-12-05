// Builds the Windows and Linux downloads of a release without GitHub Actions and uploads them to the GitHub release of
// the tag: Windows on this PC, Linux over SSH on a Linux machine with Docker (in an Ubuntu 22.04 container, so the
// .deb and AppImage run on the oldest supported glibc). The macOS download is built on a Mac with
// scripts/release-macos.sh.
//
//   npm run release:local                    the tag of package.json's version (v1.2.3)
//   npm run release:local -- --tag v1.2.3    another tag
//   npm run release:local -- --only linux    one platform (windows or linux)
//   npm run release:local -- --no-upload     build and keep the files in release-files/<version>, do not upload
//
// The source is the tag as committed, checked out in a temporary worktree, whatever this checkout holds. The Linux
// machine is LINUX_BUILD_HOST (user@host) from the environment or the git-ignored .env.local. Each platform runs its
// tests before it packages; the upload happens only when every platform asked for has built.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, copyFileSync, createWriteStream } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const pkgVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const tag = opt('--tag') ?? `v${pkgVersion}`;
const version = tag.replace(/^v/, '');
const only = opt('--only');
const upload = !args.includes('--no-upload');
const platforms = only ? [only] : ['windows', 'linux'];
if (platforms.some(p => p !== 'windows' && p !== 'linux')) fail(`--only takes windows or linux, not ${only}`);
if (platforms.includes('windows') && process.platform !== 'win32') fail('The Windows download is built on Windows: use --only linux here.');

function fail(msg) { console.error(msg); process.exit(1); }
function readEnvLocal() {
  const f = join(root, '.env.local');
  if (!existsSync(f)) return {};
  return Object.fromEntries(readFileSync(f, 'utf8').split(/\r?\n/)
    .map(l => l.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*"?([^"]*)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2]]));
}
const linuxHost = process.env.LINUX_BUILD_HOST ?? readEnvLocal().LINUX_BUILD_HOST;
if (platforms.includes('linux') && !linuxHost) fail('Set LINUX_BUILD_HOST=user@host in .env.local (the Linux machine with Docker).');

function git(...a) {
  const r = spawnSync('git', a, { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) fail(`git ${a.join(' ')}: ${r.stderr.trim()}`);
  return r.stdout.trim();
}
const commit = git('rev-parse', `${tag}^{commit}`);
const tagVersion = JSON.parse(git('show', `${tag}:package.json`)).version;
if (tagVersion !== version) fail(`Tag ${tag} does not match its package.json version ${tagVersion}`);

// rustup's cargo is not always on PATH in Windows shells
const env = { ...process.env };
const pathKey = Object.keys(env).find(k => k.toUpperCase() === 'PATH') ?? 'PATH';
const cargoBin = join(homedir(), '.cargo', 'bin');
if (existsSync(cargoBin)) env[pathKey] = `${cargoBin}${delimiter}${env[pathKey] ?? ''}`;

const out = join(root, 'release-files', version);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
console.log(`Release ${tag} (${commit.slice(0, 7)}): ${platforms.join(' and ')}; files in ${out}`);

/** Runs a command with each output line prefixed, also into a log file; resolves on exit 0. */
function run(label, cmd, cmdArgs, { cwd = root, shell = false, input } = {}) {
  return new Promise((ok, no) => {
    const log = createWriteStream(join(out, `${label}.log`), { flags: 'a' });
    const p = spawn(cmd, cmdArgs, { cwd, env, shell, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    if (input) input(p.stdin);
    for (const s of [p.stdout, p.stderr]) {
      let rest = '';
      s.on('data', d => {
        log.write(d);
        const lines = (rest + d.toString()).split(/\r?\n/);
        rest = lines.pop();
        for (const l of lines) console.log(`[${label}] ${l}`);
      });
      s.on('end', () => { if (rest) console.log(`[${label}] ${rest}`); });
    }
    p.on('error', no);
    p.on('close', code => { log.end(); code === 0 ? ok() : no(new Error(`${label}: ${cmd} ${cmdArgs.join(' ')} exited ${code}`)); });
  });
}

async function buildWindows() {
  const wt = join(tmpdir(), `vibebasic-release-${version}`);
  spawnSync('git', ['worktree', 'remove', '--force', wt], { cwd: root });
  rmSync(wt, { recursive: true, force: true });
  // The tests read sources byte for byte, as committed (LF).
  git('-c', 'core.autocrlf=false', 'worktree', 'add', '--detach', wt, commit);
  // Share this checkout's cargo target directory, so only what changed is compiled again.
  const target = join(root, 'src-tauri', 'target');
  env.CARGO_TARGET_DIR = target;
  try {
    await run('windows', 'npm ci', [], { cwd: wt, shell: true });
    await run('windows', 'npm test', [], { cwd: wt, shell: true });
    await run('windows', 'npx tauri build --bundles nsis', [], { cwd: wt, shell: true });
    await run('windows', 'cargo test --manifest-path src-tauri/Cargo.toml', [], { cwd: wt, shell: true });
    const nsis = join(target, 'release', 'bundle', 'nsis');
    const setup = readdirSync(nsis).find(f => f.includes(version) && f.endsWith('-setup.exe'));
    if (!setup) throw new Error(`windows: no ${version} installer in ${nsis}`);
    copyFileSync(join(nsis, setup), join(out, `VibeBasic-${version}-windows-x64-setup.exe`));
    let exe = join(target, 'release', 'VibeBasic.exe');
    if (!existsSync(exe)) exe = join(target, 'release', 'app.exe');
    const portable = join(wt, 'portable');
    mkdirSync(portable, { recursive: true });
    copyFileSync(exe, join(portable, 'VibeBasic.exe'));
    await run('windows', 'powershell', ['-NoProfile', '-Command',
      `Compress-Archive -Force -Path '${join(portable, 'VibeBasic.exe')}' -DestinationPath '${join(out, `VibeBasic-${version}-windows-x64.zip`)}'`]);
    console.log('[windows] done');
  } finally {
    delete env.CARGO_TARGET_DIR;
    spawnSync('git', ['worktree', 'remove', '--force', wt], { cwd: root });
  }
}

async function buildLinux() {
  const ssh = (...a) => ['-o', 'BatchMode=yes', linuxHost, ...a];
  const dir = 'vibebasic-release';
  // The tag's source, as committed; the build tools from this checkout (an older tag may not have them).
  await run('linux', 'ssh', ssh(`rm -rf ~/${dir} ~/${dir}-tools && mkdir -p ~/${dir} ~/${dir}-tools`));
  await run('linux', 'ssh', ssh(`tar -x -C ~/${dir}`), {
    input: stdin => { const a = spawn('git', ['archive', '--format=tar', commit], { cwd: root }); a.stdout.pipe(stdin); },
  });
  for (const f of ['Dockerfile', 'build.sh']) {
    const text = readFileSync(join(root, 'scripts', 'linux-build', f), 'utf8').replace(/\r\n/g, '\n');
    await run('linux', 'ssh', ssh(`cat > ~/${dir}-tools/${f}`), { input: stdin => stdin.end(text) });
  }
  await run('linux', 'ssh', ssh(`docker build -q -t vibebasic-linux-build ~/${dir}-tools`));
  await run('linux', 'ssh', ssh([
    'docker run --rm',
    `-v ~/${dir}:/src -v ~/${dir}-tools:/tools:ro`,
    '-v vibebasic-cargo-registry:/opt/cargo/registry -v vibebasic-target:/cache/target -v vibebasic-npm:/root/.npm',
    `-e CARGO_TARGET_DIR=/cache/target -e VERSION=${version} -e OWNER=$(id -u):$(id -g)`,
    'vibebasic-linux-build bash /tools/build.sh',
  ].join(' ')));
  for (const ext of ['deb', 'AppImage']) {
    const name = `VibeBasic-${version}-linux-x64.${ext}`;
    await run('linux', 'scp', ['-q', '-o', 'BatchMode=yes', `${linuxHost}:${dir}/release-files/${name}`, join(out, name)]);
  }
  console.log('[linux] done');
}

const jobs = { windows: buildWindows, linux: buildLinux };
const results = await Promise.allSettled(platforms.map(p => jobs[p]()));
const failed = results.map((r, i) => [platforms[i], r]).filter(([, r]) => r.status === 'rejected');
for (const [p, r] of failed) console.error(`\n${p} failed: ${r.reason.message} (log: ${join(out, `${p}.log`)})`);
if (failed.length) process.exit(1);

const files = readdirSync(out).filter(f => !f.endsWith('.log')).map(f => join(out, f));
console.log(`\nBuilt:\n${files.map(f => `  ${f}`).join('\n')}`);
if (!upload) { console.log('\n--no-upload: nothing uploaded.'); process.exit(0); }

const gh = (...a) => spawnSync('gh', a, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
if (gh('release', 'view', tag).status !== 0) {
  // the tag's section of CHANGELOG.md, without the heading
  const lines = git('show', `${tag}:CHANGELOG.md`).split(/\r?\n/);
  const start = lines.findIndex(l => l.startsWith(`## [${version}]`));
  const end = start < 0 ? -1 : lines.findIndex((l, i) => i > start && l.startsWith('## ['));
  const notes = start < 0 ? 'See [CHANGELOG.md](CHANGELOG.md).' : lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim();
  const notesFile = join(out, 'notes.md');
  writeFileSync(notesFile, notes + '\n');
  if (gh('release', 'create', tag, '--verify-tag', '--title', `VibeBasic ${version}`, '--notes-file', notesFile).status !== 0
      && gh('release', 'view', tag).status !== 0) fail(`Could not create the release ${tag}.`);
}
if (gh('release', 'upload', tag, ...files, '--clobber').status !== 0) fail('The upload failed.');
console.log(`\nUploaded ${files.length} files to the release ${tag}.`);
