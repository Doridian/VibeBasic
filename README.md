<img src="docs/images/icon.png" width="128" align="right" alt="VibeBasic icon">

# VibeBasic

A Visual Basic 6 clone for macOS, Windows and Linux, with the authentic Windows 98 look and a built-in AI assistant that connects to OpenAI-compatible servers, including your own local model.

![VibeBasic: the Drawing App preset in the form designer, with its code window, toolbox, Project Explorer and Properties window](docs/images/ide.jpg)

Design forms, write VB6 code and run it, in the Windows 98 look you remember.

Like the project? All support helps. Thank you in advance!

<a href="https://ko-fi.com/stigern"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="48"></a>

## What it does

- **Projects:** start from Standard EXE, MDI Application, Sub Main, Data Project, VB Enterprise Edition Controls or the AI Wizard, or from a ready-made Text Editor, Drawing App or Serial Terminal.
- **Form designer:** drag controls onto a form, set their properties and double-click to write event code.
- **Menus:** the VB6 Menu Editor (Ctrl+E) with access keys, submenus, shortcuts, menu arrays and popup menus.
- **MDI:** an MDI form with child windows, `Arrange`, a Window list and merged menus.
- **The VB6 language:** subs, functions, classes with events, control arrays, `On Error`, file I/O, `SaveSetting`, ADO, `Dictionary`, `FileSystemObject` and VB6's own number and date rules.
- **Graphics and printing:** `Line`, `Circle`, `PSet`, `PaintPicture` and `AutoRedraw`, and the `Printer` object with a print preview.
- **Forms at run time:** drag and drop (also files from Finder or Explorer), `Validate`, `Clipboard`, `Screen`, `Forms` and the hourglass.
- **Code window:** VB6 or Visual Studio colours, folding, and IntelliSense with a short explanation for each item.
- **Run and debug:** F5 runs the program in real windows, with breakpoints, stepping, the Immediate, Locals, Watch and Call Stack windows, and Edit and Continue.
- **Open VB6 projects:** reads `.vbp` projects with their `.frm`, `.frx`, `.bas` and `.cls` files.
- **Make app:** builds a standalone program: an `.app` on macOS, a single `.exe` on Windows, an executable on Linux.
- **Controls:** 61 control types. Turn on more under **Project > Components (Ctrl+T)**:
  - Common Controls: TreeView, ListView, Toolbar, StatusBar, ImageList, CoolBar, DTPicker, Calendar and more.
  - Media and data: MSFlexGrid, MSChart, RichTextBox, MaskedEdit and MediaPlayer.
  - Networking: WebBrowser, Inet and Winsock.
  - Serial ports: MSComm, for an Arduino or a 3D printer over USB.
  - Databases: Data, ADO Data, DataGrid, DataList and DataCombo, on SQLite files.
  - Sheridan 3D controls and Microsoft Agent, with characters of its own.
  - **GameView**, VibeBasic's own control for 2D games: sprites that move, collide and animate, keyboard and mouse, and a camera. Sprites can be shapes, text or emoji, so no picture files are needed.
  - **SoundFX**, VibeBasic's own sound effects: `Sfx1.Play "coin"` plays a sound made on the spot from a short recipe such as `laser:slide=-24`, so no sound files are needed. 19 presets (coin, jump, laser, explosion, powerup and more), music from notes or five ready-made songs (`Sfx1.PlayNotes "song:arcade", 40, True`), plain words such as `"gameover"` or `"score"` for presets, and a sound designer with sliders, a waveform and Export WAV.
- **AI assistant:** works with any OpenAI-compatible server: local ones such as Ollama, LM Studio or vLLM, or cloud services such as DeepSeek, OpenRouter or OpenAI:
  - **AI Wizard** builds a whole program from your description.
  - **Ask AI** (Ctrl+I) writes code or lays out controls, and suggests a fix when the program stops on an error.
  - **Run, Test and Fix with AI** tries your program and fixes run-time errors.
  - **Sound effects:** tick it in the Wizard or Ask AI and the AI adds a SoundFX with sounds for your program. In the sound designer, **Describe with AI** turns "a heavy metal door slamming" into sounds to listen to.
  - **Effort** sets how hard the AI works: from Quick to Maximum, where it plans, tests and reviews its own answer.
  - With a vision model the AI sees your form. Every change is shown as a preview first and can be undone in one step.

![The AI Wizard: a program description, look, improvements, Effort and the request the AI gets](docs/images/ai-wizard.jpg)

The **AI Wizard** turns a description into a new program; the request it will send updates as you choose.

![Ask AI in a code window: the request, what to work on, images, instructions, AI power and the context to send](docs/images/ask-ai.jpg)

**Ask AI** changes the code or form you are working on, and shows exactly what it will send. **Effort** sets how hard the AI works on it.

<img src="docs/images/gameview.png" width="684" alt="A small game made with GameView: a rocket dodging falling rocks, with stars, a score and a game window in the Windows 98 look">

**GameView** runs 2D games in your program. This one is about 40 lines of VB code.

<img src="docs/images/sound-designer.png" width="522" alt="The sound designer: a list of named sounds, a preset and wave, the recipe, sliders for pitch, length and more, a waveform, and Describe with AI">

The **sound designer** opens from the Sounds property of a SoundFX. Every sound is a one-line recipe that the AI can write too.

## Download

Get the files from the [latest release](https://github.com/Stigern/VibeBasic/releases/latest) (X.Y.Z is the version):

| System | File | |
|---|---|---|
| macOS 12 or later, Apple Silicon | `VibeBasic-X.Y.Z-macos-arm64.zip` | Unzip and move VibeBasic.app to Applications. |
| Windows 10 or 11 (x64) | `VibeBasic-X.Y.Z-windows-x64-setup.exe` | The installer: Start menu entry and uninstaller. |
| | `VibeBasic-X.Y.Z-windows-x64.zip` | Portable: `VibeBasic.exe` alone, nothing installed. |
| Linux x64 (Debian, Ubuntu…) | `VibeBasic-X.Y.Z-linux-x64.deb` | `sudo apt install ./VibeBasic-X.Y.Z-linux-x64.deb` installs it with its dependencies. |
| Linux x64 (other distributions) | `VibeBasic-X.Y.Z-linux-x64.AppImage` | `chmod +x` it and run it. |

The apps are not signed by Apple or Microsoft, so the first start needs one extra step:

- **macOS:** right-click VibeBasic.app and choose **Open**, then **Open** again (on macOS 15 or later: try to open it once, then click **Open Anyway** under System Settings > Privacy & Security).
- **Windows:** if SmartScreen says "Windows protected your PC", click **More info**, then **Run anyway**. VibeBasic uses the Microsoft Edge WebView2 runtime, which Windows 10 and 11 have; the installer fetches it when it is missing.
- **Linux:** VibeBasic needs WebKitGTK 4.1 (the .deb pulls it in). The AppImage brings its own, but the programs you make with it use the system's: `sudo apt install libwebkit2gtk-4.1-0` on Debian and Ubuntu, `sudo dnf install webkit2gtk4.1` on Fedora. Debian 12, Ubuntu 22.04 or newer.

## Build

Requires Node.js, Rust and the Tauri 2 prerequisites.

```bash
npm install
npm run tauri dev      # run the IDE
npm run build:app      # build VibeBasic.app (scripts/build-app.sh runs tauri build)
npm test               # run the tests
npm run ci             # run CI locally: type check, tests, frontend build, Rust tests
```

On Windows and Linux, build with `npx tauri build --bundles nsis` or `npx tauri build --bundles deb,appimage` (tauri.conf.json lists only the macOS bundle). The release files are built without GitHub Actions: Windows and Linux with `npm run release:local` (`scripts/release-local.mjs`), macOS on a Mac with `scripts/release-macos.sh`; CI (`ci.yml`) runs the type check and the tests on all three systems for every push, but `main` does not require it: run `npm run ci` (`scripts/ci.mjs`, the same steps) locally before pushing to `main`.

GitHub holds the source and the releases: `main` holds the current source, and version tags identify released source. Publish a release by pushing its version tag after the version files and changelog are committed to `main`, then build the downloads from that tag:

- **Windows and Linux**, on a Windows PC: `npm run release:local`. It checks out the tag in a temporary worktree, runs the tests and builds the Windows installer and portable zip on the PC, and at the same time the Linux .deb and AppImage over SSH on a Linux machine with Docker, in an Ubuntu 22.04 container so they run on older systems too. Name that machine in `.env.local`: `LINUX_BUILD_HOST=user@host`. When both have built, it creates the GitHub release with the tag's changelog section as its notes, if there is none yet, and uploads the files. `--only windows` or `--only linux` builds one, `--no-upload` keeps the files in `release-files/<version>`, and `--tag v1.2.3` builds another tag.
- **macOS**, on a Mac: `git checkout vX.Y.Z && npm ci && scripts/release-macos.sh` runs the tests, builds and signs the app (see Code signing below) and uploads its zip to the release.

Running a script again replaces that platform's files. Other local builds are for development and testing. As a backup, the Release workflow on GitHub (`.github/workflows/release.yml`, run by hand with an existing tag) builds Windows and Linux; choose `linux` to rebuild only the Linux downloads.

### Code signing (macOS)

The signing identity is not in the repository. To sign your builds, create a file `.env.local` next to `package.json` (it is git-ignored) with your own identity:

```bash
APPLE_SIGNING_IDENTITY="Apple Development: Your Name (TEAMID)"
```

`security find-identity -v -p codesigning` lists the identities on your Mac. `npm run build:app` loads `.env.local`, and the Tauri bundler reads `APPLE_SIGNING_IDENTITY` from the environment. Sign every build with the same identity, or macOS asks again for permissions such as Local Network access (Winsock). Without an identity the app is built unsigned.

## AI setup

1. Open **Tools > Options > AI**.
2. Enter the server's base URL, such as `http://<host>:11434/v1` for Ollama or `http://<host>:8000/v1` for vLLM. Or press **Search LAN...** to find servers on this computer, your network or Tailscale.
3. Press **Test Connection**. It picks the model and finds out whether it can see pictures.

### Cloud AI services

Any service with an OpenAI-compatible API works too. Enter its base URL and your API key, then press Test Connection:

| Service | Base URL |
|---|---|
| DeepSeek | `https://api.deepseek.com/v1` |
| OpenRouter (Claude, Gemini, DeepSeek, Qwen and more) | `https://openrouter.ai/api/v1` |
| OpenAI | `https://api.openai.com/v1` |
| Groq | `https://api.groq.com/openai/v1` |

Cloud services charge per token. Effort Thorough and Maximum send several requests per answer, so they cost more. When a service has a lower output limit than VibeBasic asks for, VibeBasic uses the service's limit.

Good to know:

- **Search LAN** checks the usual ports (Ollama 11434, LM Studio 1234, vLLM 8000, llama.cpp 8080) only when you press Start, and sends your API key only if you tick that. For Tailscale, tick **Include Tailscale peers** and choose the devices.
- A **vision model** (such as Qwen3-VL) lets the AI see your forms.
- **Thinking** and **Output budget** are set in Options and can be changed for each request in Ask AI. **Effort** (Quick, Normal, Thorough, Maximum) trades speed for better answers.
- **Tools > AI Log** shows the model, token counts, timing and outcome of each request, never your prompts or answers.
- You can explore the AI Wizard before setting up a server. It asks for the setup when you press Create.

## Status

VibeBasic is a hobby project and a work in progress by [Stig Moen](https://stigern.net/). See [CHANGELOG.md](CHANGELOG.md) for what is new in each version.

Not supported yet: `Declare` (calling DLLs and system APIs), UserControls, Property Pages and other ActiveX designers, the OLE container, DDE, and some rarely used members of the bigger controls. VibeBasic runs VB6-style code in its own interpreter; it does not run VB6 `.exe` files or real ActiveX `.ocx` files.

The look is inspired by Visual Basic 6 and Windows 98. The UI uses [98.css](https://github.com/jdan/98.css). All icons and Agent characters are original artwork.

## Support the project

If you like VibeBasic and want to support its development, you can buy me a coffee on Ko-fi. All support helps. Thank you in advance!

<a href="https://ko-fi.com/stigern"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="48"></a>

## License

VibeBasic is released under the [MIT License](LICENSE). The bundled 98.css and fonts in `src/ui98/vendor/` keep their own licenses, which are next to them in that folder.

## More nostalgia

Looking for more 90s nostalgia? Check out [Bevel95](https://github.com/madkmedia/Bevel95) by madkmedia.

[![Bevel95 by madkmedia](docs/images/bevel95.png)](https://github.com/madkmedia/Bevel95)
