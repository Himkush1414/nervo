<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo.png">
    <img alt="Nervo" src="docs/assets/logo-light.png" width="112">
  </picture>
</p>

<h1 align="center">Nervo</h1>

<p align="center"><b>A live nervous system for building websites and apps with Claude Code.</b></p>

<p align="center">
  <a href="https://github.com/Himkush1414/nervo/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Himkush1414/nervo?style=flat-square&label=release&labelColor=000000&color=0b6797"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/github/license/Himkush1414/nervo?style=flat-square&labelColor=000000&color=0b6797"></a>
</p>

## Features

- **Design rules as memory:** 30 rules with sources, which Claude Code looks up over MCP.
- **Reflexes:** a linter checks every UI file Claude writes, and a floor gate runs before it finishes.
- **A live nerve map:** real signals glow along a 3D anatomical body; click any part to see its own graph.
- **A local chat:** a local model through Ollama, or a clearly labelled echo mode, on `127.0.0.1` with a session token.
- **Scaffolds:** start a project that passes every floor rule from the first line.
- **Local and free:** no accounts, no telemetry.

## Install

```sh
/plugin marketplace add Himkush1414/nervo     # inside Claude Code
/plugin install nervo@nervo                   # inside Claude Code
npm install -g https://github.com/Himkush1414/nervo/releases/download/v0.1.0/nervo-wns-0.1.0.tgz && nervo view
```

**Status:** v0.1.0 is released; the 3D nerve map and the chat are on `main` for v0.2. Tested on Linux (Windows WSL); macOS and native Windows are untested.

## Docs

[Getting started](docs/getting-started.md) · [Nervo in detail](docs/OVERVIEW.md) · [Rules](docs/rules/README.md) · [Roadmap](docs/ROADMAP.md) · [Architecture](docs/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## Licence

[MIT](LICENSE). Third-party licences are in [LICENSES/THIRD_PARTY.md](LICENSES/THIRD_PARTY.md).

<sub>Anatomy: [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/), © The Database Center for Life Science, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), simplified and recoloured; most nerve paths are generated and approximate.</sub>
