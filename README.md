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
- **Controls:** 59 control types. Turn on more under **Project > Components (Ctrl+T)**:
  - Common Controls: TreeView, ListView, Toolbar, StatusBar, ImageList, CoolBar, DTPicker, Calendar and more.
  - Media and data: MSFlexGrid, MSChart, RichTextBox, MaskedEdit and MediaPlayer.
  - Networking: WebBrowser, Inet and Winsock.
  - Serial ports: MSComm, for an Arduino or a 3D printer over USB.
  - Databases: Data, ADO Data, DataGrid, DataList and DataCombo, on SQLite files.
  - Sheridan 3D controls and Microsoft Agent, with characters of its own.
- **AI assistant:** works with any OpenAI-compatible server, such as Ollama, LM Studio or vLLM:
  - **AI Wizard** builds a whole program from your description.
  - **Ask AI** (Ctrl+I) writes code or lays out controls, and suggests a fix when the program stops on an error.
  - **Run, Test and Fix with AI** tries your program and fixes run-time errors.
  - **Effort** sets how hard the AI works: from Quick to Maximum, where it plans, tests and reviews its own answer.
  - With a vision model the AI sees your form. Every change is shown as a preview first and can be undone in one step.

![The AI Wizard: a program description, look and improvements, and the request the AI gets](docs/images/ai-wizard.jpg)

The **AI Wizard** turns a description into a new program; the request it will send updates as you choose.

![Ask AI in a code window: the request, what to work on, images, instructions and the context to send](docs/images/ask-ai.jpg)

**Ask AI** changes the code or form you are working on, and shows exactly what it will send.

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
```

On Windows and Linux, build with `npx tauri build --bundles nsis` or `npx tauri build --bundles deb,appimage` (tauri.conf.json lists only the macOS bundle). The release files are built by GitHub Actions (`.github/workflows/release.yml`) for each version tag; CI (`ci.yml`) runs the type check and the tests on all three systems.

GitHub is the source of truth: `main` holds the current source, and version tags identify released source. Publish a release by pushing its version tag after the version files and changelog are committed to `main`. GitHub Actions runs the tests and builds every download from that tag; reruns replace all release assets with those builds. Local builds are for development and testing.

To retry a release after a runner or package-mirror failure, run the Release workflow manually with the existing tag. Choose `linux` to rebuild only the Linux downloads, or `all` for every platform. Both the source and release notes are read from that tag; existing downloads for other platforms are kept.

### Code signing (macOS)

The signing identity is not in the repository. To sign your builds, create a file `.env.local` next to `package.json` (it is git-ignored) with your own identity:

```bash
APPLE_SIGNING_IDENTITY="Apple Development: Your Name (TEAMID)"
```

`security find-identity -v -p codesigning` lists the identities on your Mac. `npm run build:app` loads `.env.local`, and the Tauri bundler reads `APPLE_SIGNING_IDENTITY` from the environment. Sign every build with the same identity, or macOS asks again for permissions such as Local Network access (Winsock). Without an identity the app is built unsigned.

## AI setup

In the desktop app, **Tools > Options > AI > Search LAN...** finds AI servers on this computer, your local network or Tailscale. Select the networks/devices and ports to check, then press Start. Choose a result and press Use to fill the server URL and model; press OK in Options to keep them. The search shows each server's kind, models and response time, supports Stop/Close, and remembers your ports and five recent server URLs.

For **Tailscale**, connect its desktop client and tick **Include Tailscale peers**. VibeBasic reads the local client's known online IPv4 peers and lists them individually; select the devices to check. Untick LAN networks to search only Tailscale. The full Tailscale address range is never swept. The AI server must listen on its Tailscale address or all interfaces, and your tailnet's access policy must allow the chosen port. Peer connections allow two seconds for direct or relayed connections. If Tailscale is missing or disconnected, the dialog explains how to reconnect and LAN search remains available.

The default ports are 11434 (Ollama), 1234 (LM Studio), 8000 (vLLM) and 8080 (llama.cpp). LAN discovery checks selected private IPv4 networks, capped to /24; link-local networks are optional. LAN and Tailscale discovery together are capped to 1,024 hosts, plus localhost. Merely opening the dialog sends no probes. Your API key is excluded from discovery unless you select **Use API key when searching**. A server must listen on the relevant network address and allow the chosen port through its firewall to be found. Search LAN requires the macOS, Windows or Linux desktop app.

Set up the AI under Tools > Options > AI. Enter the server's base URL, for example `http://<host>:11434/v1` for Ollama or `http://<host>:8000/v1` for vLLM, and press Test Connection: it picks the model, and finds out whether the server understands pictures and structured output. A vision model (such as Qwen3-VL or a multimodal Qwen) lets the AI see your forms. Thinking sets reasoning effort. Medium is the default; Low, Medium and XHigh are available (with legacy High and Server default choices). The **Output budget (tokens)** field sets `max_tokens`, initially 65536: reasoning and the final answer share this budget. It is separate from the model’s total context window, which also contains input and images. Fast follow-up rounds are opt-in; otherwise follow-ups keep your selected effort. Ask AI and the AI Wizard also have **Effort** (Quick, Normal, Thorough, Maximum) for each request: Thorough and Maximum think extra high, make more check-and-fix rounds and have the AI review its answer against your request before you see it. They are slower, but get hard requests right more often. At these levels the AI Wizard also plans the program first, with test cases, and checks the finished program against them. The review sees a picture of the proposed form, and Maximum writes three answers at once and goes on with the best.

If a response reaches `finish_reason=length`, VibeBasic reports that the output limit was reached and does not retry or continue automatically. Reasoning alone, an empty answer or an interrupted response is not a successful result. Tool calls stay separate from answer text; VibeBasic does not execute them automatically. HTTP failures, timeouts and refused connections have distinct outcomes.

**Tools > AI Log** shows content-free diagnostics: client/server request IDs, model, reasoning effort, `max_tokens`, token usage (including reasoning when reported), HTTP status, finish reason, duration and failure category. It does not record prompts, pictures, reasoning text, answer text, tool arguments or raw server error bodies. Counts not reported by the server are shown as unavailable.


To create a program, choose **Tools > AI Wizard...** or **File > New Project > AI Wizard**. Start from an example or describe your own program, choose its colours, language and size, and adjust the improvements and sliders. The request updates as you make choices; Copy puts it on the clipboard. Press Create to ask the AI, then review the generated form and code before applying them.

You can open and explore the wizard before configuring AI. If setup is needed when you press Create, save the server and model in Options to continue with the same request. If you turned off the startup chooser, the wizard remains available under Tools; **Tools > Options > General > Prompt for project at startup** restores the chooser.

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
