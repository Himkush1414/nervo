<h1 align="center">Nervo</h1>

<p align="center"><b>World Nervous System</b><br>
Design rules, reflexes and a live nerve map for building websites and apps with Claude Code.</p>

<p align="center">
  <a href="https://github.com/Himkush1414/nervo/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Himkush1414/nervo?style=flat-square&label=release&labelColor=000000&color=0b6797"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/github/license/Himkush1414/nervo?style=flat-square&labelColor=000000&color=0b6797"></a>
</p>

---

## What it is

**Nervo gives Claude Code a nervous system for UI work.** A catalog of 30 design rules is its memory. A linter that runs after every edit is its reflexes. A gate before Claude finishes is its pain response.

Every part sends **signals** along typed **nerves** into one event log, and `nervo view` shows them on a live map. Everything is local and free, with no accounts and no telemetry.

> **Status: v0.1.0, the first release.** Tested with Claude Code on Linux (Windows WSL). macOS and native Windows should work but haven't been tested yet. Not on npm yet.

## How a signal flows

One edit, from Claude writing a file to the finding coming back:

```mermaid
flowchart LR
  cortex["CORTEX<br/>Claude Code"]
  senses["SENSES<br/>hooks"]
  reflex["REFLEX ARC<br/>linter · 26 checks"]
  thalamus["THALAMUS<br/>MCP server"]
  memory[("MEMORY<br/>30 rules · 10 patterns")]
  cord[["SPINAL CORD<br/>.nervo/events.jsonl"]]
  map["NERVE MAP<br/>nervo view"]

  cortex -- "Write / Edit" --> senses
  senses -- "cc.file.written" --> reflex
  reflex -- "lint.finding" --> senses
  senses -- "findings + floor gate" --> cortex
  cortex -- "rules_search, lint" --> thalamus
  thalamus --> memory
  senses -.-> cord
  reflex -.-> cord
  thalamus -.-> cord
  cord -.-> map
```

Solid arrows are signals between organs. Dotted arrows are every signal being recorded in the log, which the map reads live.

## The body map

Each body part is named for the real Nervo component that does its job. The status column says what exists today.

| Organ | What it is in Nervo | Status | Rating |
|---|---|---|---|
| Cortex | Claude Code itself, guided by the `nervo-design` skill. Nervo never calls a paid API | SHIPPED | REALISTIC |
| Thalamus | MCP server with 6 read-only tools: search and read rules and patterns, lint, read tokens | SHIPPED | REALISTIC |
| Long-term memory | Rule catalog (30 rules) and pattern library (10 patterns), written from scratch with sources | SHIPPED | REALISTIC |
| Procedural memory | Scaffolds: `next-app` and `static-site` | SHIPPED | REALISTIC |
| Spinal cord | Signal bus with schema-checked nerves, and the shared `.nervo/events.jsonl` log | SHIPPED | REALISTIC |
| Touch | Claude Code hooks: session start, after each edit, before finishing | SHIPPED | REALISTIC |
| Reflex arc | Design linter: 26 static checks over HTML, JSX/TSX, CSS and design tokens | SHIPPED | REALISTIC |
| Withdrawal reflex | Floor gate: asks Claude once to fix floor issues before it finishes | SHIPPED | REALISTIC |
| Motor | `nervo init` and `nervo new` | SHIPPED | REALISTIC |
| Heart and homeostasis | Heartbeats and health colours. An organ is never shown green without data | SHIPPED | REALISTIC |
| Interface | The CLI and the nerve map (`nervo view`), now a real 3D anatomy | SHIPPED (3D on main, unreleased) | REALISTIC |
| Nerve Map 2 | Sidebar, search, the Nervo Lens panel, Organ files, a time strip | PLANNED · v0.2 | REALISTIC |
| 3D anatomy | A real anatomical 3D model from openly licensed mesh data: bones, brain, spinal cord, nerves and vessels you can click, with live signal pulses | PLANNED · v0.2 | STRETCH |
| Eyes | Render checks in a real browser: contrast, overflow, tiny text | PLANNED | REALISTIC |
| Proprioception | File watcher while the map is open | PLANNED | REALISTIC |
| Cerebellum | Compares design tokens with what actually renders | PLANNED | REALISTIC |
| Immune system | Organ manifests and quarantine, then a sandbox for community organs | PLANNED · v2 | REALISTIC (sandbox: STRETCH) |
| Plasticity | Learning which patterns work from real outcomes | PLANNED · v2 | STRETCH |
| Voice | Local speech in and out, open source and optional | PLANNED · v3 | STRETCH |
| Self-model | Research into measurable self-monitoring. No claims of consciousness | RESEARCH | MOONSHOT |

## Quick start

You need **Node.js 22+** and **Claude Code**. Inside Claude Code:

```
/plugin marketplace add Himkush1414/nervo
/plugin install nervo@nervo
```

That adds the skill, the hooks and the MCP server. For the `nervo` command in your terminal:

```sh
npm install -g https://github.com/Himkush1414/nervo/releases/download/v0.1.0/nervo-wns-0.1.0.tgz
cd your-project
nervo init       # config, contrast-checked tokens, DESIGN.md, PRODUCT.md (never overwrites)
nervo lint       # check UI files yourself
nervo view       # open the live nerve map
```

Or start a new project that passes every rule from the first line: `nervo new next-app my-app` or `nervo new static-site my-site`.

The full walkthrough is in [Getting started](docs/getting-started.md).

### Troubleshooting

**`/plugin install` fails with "No ED25519 host key is known for github.com".** Claude Code is cloning the plugin over SSH, and your machine has never connected to GitHub over SSH. Tell git to use HTTPS for GitHub, then retry the install:

```sh
git config --global url."https://github.com/".insteadOf "git@github.com:"
```

**Anything else:** run `nervo doctor`. It checks Node.js, the plugin files, your config, your tokens and the event log, and says what to fix.

## The rule catalog

30 rules in three severities. Every rule has a source or a written rationale, plus test fixtures.

| Severity | Count | Meaning | Examples |
|---|---|---|---|
| **floor** | 12 | Accessibility, security and honesty basics. Can never be waived | `a11y-contrast-text`, `a11y-focus-visible`, `a11y-img-alt`, `motion-reduced-motion`, `content-no-invented-facts` |
| **reflex** | 14 | Generic or careless defaults. Can be waived with a written reason | `fx-no-gradient-text-default`, `layout-no-nested-cards`, `color-tokens-not-hex`, `motion-no-infinite-decoration` |
| **polish** | 4 | Advice | `type-scale-consistent`, `perf-font-display`, `motion-duration-range` |

Browse them with `nervo rules`, or read [every rule](docs/rules/README.md).

## The nerve map

`nervo view` serves a live map on `127.0.0.1`. Since v0.2 the body is a real anatomical 3D model, a dark x-ray of BodyParts3D meshes with every bone, vessel and brain region as its own clickable part. Nervo's organs sit on real anatomy: the cortex on the cerebral hemispheres, memory on the hippocampi, reflexes in the spinal column, touch in the left hand. Organs light up as signals arrive, and each one shows its health as a colour **and** a symbol. You can turn, zoom and pan the body, switch to a point cloud, toggle and fade the layers (skeleton, nerves, vessels, brain, organs, skin), and search any of the 1,074 parts. The organs list and full keyboard control still work.

The first run downloads the model (about 17 MB, [CC BY 4.0](#credits)) from the `anatomy-v1` release, checks its SHA-256 and caches it, so later runs work offline. Without WebGL, the viewer says so, and the organs and signals views keep working.

![Screenshot of nervo view during a real Claude Code session: organs on a body outline, with health states and a live signal feed](docs/assets/nerve-map-dark.png)

*A real screenshot of the v0.1.0 2D map, taken during a Claude Code session. Screenshots of the 3D view come with v0.2.*

## Roadmap

Ratings are honest: **REALISTIC** is planned and doable, **STRETCH** is ambitious and may slip, **MOONSHOT** is research that never blocks a release.

- **v0.1.0: shipped.** Rules, linter, plugin, MCP server, scaffolds, 2D nerve map.
- **v0.2: in progress.** Nerve Map 2 (REALISTIC), then a 3D view built from real anatomical meshes, where every bone, nerve and vessel can be clicked, and signals travel as live pulses (STRETCH). Render checks in a real browser (REALISTIC).
- **Later in v0.x:** a public evaluation with wins and losses published, a docs site, `nervo study <url>` (measure a reference without copying it), and mobile rules.
- **v2, organs:** an organ API, a community registry with review, learning from outcomes.
- **v3, voice and sandbox:** local voice, and a WebAssembly sandbox for untrusted organs.

Not done yet: publishing to npm, CI hosted on GitHub (checks run in a local merge gate for now), and testing on macOS and native Windows. Details are in [ROADMAP.md](docs/ROADMAP.md).

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Security reports go through [SECURITY.md](SECURITY.md). Background reading: [Concepts](docs/concepts.md), [Vision](docs/VISION.md) and [Architecture](docs/ARCHITECTURE.md).

## Licence

[MIT](LICENSE). The rules, patterns and scaffolds are original work.

## Credits

The 3D body in `nervo view` comes from **BodyParts3D**, © The Database Center for Life Science, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Nervo simplified, renamed and recoloured it. Every change is listed in [LICENSE-ANATOMY.md](scripts/anatomy/LICENSE-ANATOMY.md), and the model is downloaded separately from the code. BodyParts3D has no limb nerves and only a stub of the spinal cord, so most nerve paths you see (spinal cord and roots, plexuses, limb, cranial and vagus nerves, fine branches) are **generated by Nervo** on the model's bone, artery and brain landmarks: approximate paths, not anatomy you can rely on. The viewer renders it with [three.js](https://threejs.org) (MIT). More in [LICENSES/THIRD_PARTY.md](LICENSES/THIRD_PARTY.md).
