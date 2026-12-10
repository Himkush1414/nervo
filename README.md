# Nervo

**Design rules, a linter and a live nerve map for building websites and apps with Claude Code.**

Claude Code writes UI fast. Nervo makes sure it's accessible, honest and not generic:
it gives Claude a catalog of design rules, checks every UI file the moment it's written,
asks Claude to fix the serious problems before it finishes, and shows you all of it
happening on a map shaped like a nervous system.

![Nervo's nerve map, showing signals from a Claude Code session](docs/images/nerve-map-dark.png)

> **Status: v0.1.0, the first release.** Tested with Claude Code on Linux (Windows WSL).
> macOS and native Windows should work but haven't been tested yet. Not on npm yet, so
> install from the GitHub release.

## 60-second start

```sh
npm install -g https://github.com/Himkush1414/nervo/releases/download/v0.1.0/nervo-wns-0.1.0.tgz
cd your-project
nervo init
```

Then in Claude Code:

```
/plugin marketplace add Himkush1414/nervo
/plugin install nervo@nervo
```

Build as usual. Run `nervo view` to watch the nerve map. The full walkthrough is in
[Getting started](docs/getting-started.md).

## What you get

| | |
|---|---|
| **30 design rules** | 12 floor (never break: contrast, alt text, focus, labels, reduced motion, no invented facts…), 14 reflex (generic AI defaults to avoid), 4 polish. Written from scratch with sources. [All rules](docs/rules/README.md) |
| **`nervo lint`** | Checks HTML, JSX/TSX, CSS and DTCG design tokens. About 100 ms for a 500-line file. |
| **Claude Code plugin** | The `nervo-design` skill, a lint hook after every edit, a floor check before Claude finishes, and an MCP server with 6 read-only tools. |
| **`nervo init` and `nervo new`** | Config, contrast-checked design tokens, DESIGN.md and PRODUCT.md for an existing project, or a new `next-app` / `static-site` that passes every rule from the start. |
| **`nervo view`** | A live map of the system on `127.0.0.1`: which parts are active, healthy or failing, and the signals between them. |
| **`nervo doctor`** | Says what's wrong with the setup, if anything. |

## Principles

- **Honest by default.** No invented testimonials, numbers or logos. No organ shows green without evidence.
- **Free and local.** No accounts, no paid services, no telemetry. Two runtime dependencies (zod, yaml).
- **Never in your way.** Hooks fail open. Nervo never overwrites your files or edits Claude Code's settings.

## Learn more

- [Getting started](docs/getting-started.md)
- [Concepts](docs/concepts.md): signals, nerves, organs, health
- [Vision](docs/VISION.md) and [Roadmap](docs/ROADMAP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## License

[MIT](LICENSE)
