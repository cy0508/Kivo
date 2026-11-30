# Kivo

[简体中文](README.md) | **English**

**A local-first AI workspace for university students** — model chat, file handling, scientific figures, schedule planning, paper drafting and slide generation in one Windows desktop app.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D6.svg)](#install)
[![Electron](https://img.shields.io/badge/Electron-44-47848F.svg)](https://www.electronjs.org/)
[![Tests](https://img.shields.io/badge/tests-1103%20passed-brightgreen.svg)](docs/KNOWN_LIMITS.md)

Students keep switching between tools for writing, figure making, note organizing and scheduling. The same material has to be moved between windows, and the model's answer rarely turns into a usable file. Kivo puts those steps into a single local workspace: read sources, run scripts and export results in place, while sessions and credentials stay on your machine and only the necessary content is sent to the model service you configure.

> Kivo ships with no model and no API key. You need to configure your own OpenAI-compatible channel before chatting.

## Built-in agents

| Agent | What it does | Typical output |
|---|---|---|
| Polish | Rewrites Chinese text in a requested tone, keeping facts and claim strength | Text, DOCX, Markdown |
| Scientific figure | Separates real image generation from data charts (Python + Matplotlib) | PNG, PDF, image files |
| Organize files | Reads a directory, proposes a plan, edits text files only after explicit approval | Checklist, workspace files |
| Schedule | Extracts deadlines from notices and syllabi into a checkable timeline | Timeline, ICS |
| Ideation | Advances ideas through questions, assumptions and counter-examples | Idea cards, text |
| Companion | Listens first, offers low-pressure suggestions when useful | Chat text |
| Paper writing | Builds outlines and paragraphs from verifiable sources | Draft, DOCX/TeX/Markdown |
| Slides | Fixes a brief and storyboard, then exports editable native PPTX | PPTX, storyboard JSON |

Each agent has its own prompt, skill bundle and tool allow-list. A tool that is not declared for an agent is never registered to the model.

## Install

Download from [Releases](https://github.com/cy0508/Kivo/releases):

| File | Description |
|---|---|
| `Kivo-0.1.0-setup.exe` | Windows x64 installer (Start menu and desktop shortcuts) |
| `Kivo-0.1.0-win64.zip` | Portable build, unzip and run `Kivo.exe` |

The installer is not code-signed, so Windows may show an "unknown publisher" warning.

## Run from source

Requires Node.js `>= 22.19.0` on Windows 10 1809+ or Windows 11.

```bash
git clone https://github.com/cy0508/Kivo.git
cd Kivo
npm ci
npm run dev
```

```bash
npm run typecheck   # TypeScript, main + renderer
npm test            # 146 test files, 1103 assertions
npm run build       # production build into out/
npm run dist:win    # Windows x64 NSIS installer
```

## Project layout

```
src/main/       Electron main process: windows, IPC, sessions, model calls
src/preload/    window.unix bridge with an explicit allow-list, no nodeIntegration
src/renderer/   React 19 UI (hand-written CSS, no UI framework)
src/core/       Process-agnostic logic: agents, prompts, tools, exporters, migrations
skills/         Skill prompt bundles shipped with the app
server/         Web preview bridge
tests/          Unit, integration and UI logic regression tests
docs/           Architecture, skills, user guide, known limits, delivery notes
```

## Security model

- A tool allow-list per agent is the permission model.
- Every file operation goes through workspace boundary checks that reject `..` escapes, out-of-root absolute paths and symlink escapes.
- Script tools only run `.py`, `.js` and `.mjs` files inside the workspace, never arbitrary shell commands.
- API keys are stored with the OS secure storage and never written to the repository.

See [ARCHITECTURE.md](docs/ARCHITECTURE.md) and [KNOWN_LIMITS.md](docs/KNOWN_LIMITS.md).

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; report security problems privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Third-party dependencies and their licenses are listed in [NOTICE.md](NOTICE.md).
