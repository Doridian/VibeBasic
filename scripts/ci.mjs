// Runs the same checks as .github/workflows/ci.yml on this machine: type check, TypeScript tests, frontend build and
// Rust tests. `npm run ci` before pushing to main; GitHub CI still runs on every push, but main does not wait for it.
// Stops at the first failing step and exits with its code.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// rustup puts cargo in ~/.cargo/bin, which is not always on PATH (Windows shells started before the install).
const cargoBin = join(homedir(), '.cargo', 'bin');
const env = { ...process.env };
if (existsSync(cargoBin)) {
  const pathKey = Object.keys(env).find(k => k.toUpperCase() === 'PATH') ?? 'PATH';
  env[pathKey] = `${cargoBin}${delimiter}${env[pathKey] ?? ''}`;
}

const steps = [
  ['Type check', 'npx tsc --noEmit'],
  ['TypeScript tests', 'npm test'],
  // tauri::generate_context! embeds the frontend (frontendDist = ../dist), so the Rust crate needs it built first.
  ['Build the frontend', 'npx vite build'],
  ['Rust tests', 'cargo test --manifest-path src-tauri/Cargo.toml'],
];

const started = Date.now();
for (const [name, command] of steps) {
  console.log(`\n=== ${name}: ${command}`);
  const t = Date.now();
  const r = spawnSync(command, { cwd: root, env, stdio: 'inherit', shell: true });
  const code = r.status ?? 1;
  if (code !== 0) {
    console.error(`\nCI failed at "${name}" (exit ${code}).`);
    process.exit(code);
  }
  console.log(`=== ${name}: ok (${((Date.now() - t) / 1000).toFixed(0)} s)`);
}
console.log(`\nCI passed in ${((Date.now() - started) / 1000).toFixed(0)} s.`);
