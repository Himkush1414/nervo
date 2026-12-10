# Nervo roadmap

Estimates are honest ranges, not promises. A milestone is done only when all of its exit criteria are met.

## v0.1: the first release (target: about 3-6 weeks of active work)

| Milestone | What | Exit criteria | Status |
|---|---|---|---|
| M0 Foundation | Tooling, CI, templates, public docs | CI green on pull requests | Done, with one change: checks run in a local merge gate (`scripts/merge-pr.sh`) because the GitHub workflow can't be pushed yet |
| M1 Core nervous system | Signals, nerves, event bus, event log, health model | ≥ 90% test coverage on the core; a concurrent-writer test passes | Done |
| M2 Rule catalog | Schemas, ~30 rules with fixtures, ~10 patterns, generators | Every rule has a source or rationale and fixtures; generated files are fresh in CI | Done: 30 rules, 10 patterns |
| M3 Reflexes | Linter with ≥ 18 static checks, waivers, `nervo lint` | Every fixture produces exactly the expected findings; a 500-line file lints in < 1.5 s | Done: 26 static checks, about 110 ms per 500-line file |
| M4 Claude Code | Plugin, skill, hooks, MCP server, `nervo init` | The plugin validates; a real Claude Code session is documented end to end | Done |
| M5 Scaffolds | `static-site`, `next-app`, `nervo new` | Each scaffold builds and has zero floor findings | Done: zero findings at every severity |
| M6 Nerve map | `nervo view`: live 2D map, health colours, details, list view, replay | Bundle within budget; keyboard and list view work; the viewer passes Nervo's own lint | Done except replay (moved to v0.2). About 7 KB gzipped |
| M7 Release | README, release workflow, first npm publish, GitHub Release | `npx nervo-wns@0.1.0 --help` works from a clean directory | In progress. v0.1.0 ships as a GitHub Release; npm publishing follows when an npm account is available |

## v0.2, workstream 1 (first): visual identity and Nerve Map 2

| Milestone | What | Rating |
|---|---|---|
| VM1 Public look | README rewrite. The hero will be a real screenshot of the 3D viewer, with a Credits section for the anatomy data | REALISTIC |
| VM2 Viewer shell | Sidebar, Ctrl/Cmd+K search, the Nervo Lens panel, Organ file drawer, time strip, a corner mini-map that pulses on real activity | REALISTIC |
| VM3 Anatomy viewer | A real anatomical 3D model from openly licensed mesh data (bones, brain, spinal cord, nerves, vessels), in an x-ray and a point-cloud style; layers, click any part to open what it maps to in Nervo, live pulses along nerves, replay. The model is a separate download with its own licence, cached for offline use | STRETCH |
| VM4 Body to Evidence | A slider that morphs the body into charts of real data: rules by severity, findings over time, events by organ, session replay | STRETCH |
| VM5 Polish and proof | Performance and accessibility pass, real screenshots, v0.2.0 | REALISTIC |

The map shows only real events. Any demo mode is labelled SIMULATED.

## v0.x after the first release

- Render checks in a real browser (optional Playwright): contrast, overflow and tiny text at several widths
- A public evaluation: the same prompts with and without Nervo, with wins **and** losses published
- A docs site and a nerve-map demo on GitHub Pages
- `nervo study <url>`: measure a reference (never copy it) and draft a pattern for review
- Expo / React Native scaffold and mobile rules
- File watcher, priority lanes, session summaries
- Nerve map replay (`nervo view --replay`) and trace highlighting
- Publish to npm and switch the plugin to the npm source

## v2: organs

- Organ API, manifest and developer mode (REALISTIC)
- Community registry with review and provenance badges (REALISTIC)
- Learning loop that ranks patterns by outcomes (STRETCH)
- Optional local semantic search (STRETCH)
- 3D nerve-map mode (STRETCH)

## v3: voice and sandbox

- WebAssembly sandbox for untrusted organs, plus signed advisories (STRETCH)
- Local voice interface: speech-to-text and text-to-speech, all open source and optional (STRETCH)
- A conversational "build me X" flow that prepares work for Claude Code (STRETCH)

## Research track (MOONSHOT, never blocks anything)

- Own fine-tuned small models on Nervo's pattern data
- "Consciousness-like" behaviour, defined only as measurable self-monitoring (a self-model, attention, reflection). No claims of real consciousness
- An anatomically accurate 3D body map

## Known risks

- The rules might not improve output enough. We'll measure early and cut rules that don't help.
- Static checks can produce false positives. Checks start narrow, every check has fixtures, and non-floor rules can be waived with a reason.
- Claude Code plugin and hook behaviour can change. Hooks fail open, and every release includes an end-to-end check.
