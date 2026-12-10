# Nervo architecture

> Status: planned. This describes the design for v0.1. Parts marked *(later)* come after the first release.

## The big picture

```
 Claude Code (the "cortex")
   ├─ loads the skill  "nervo-design"  ← generated from the rule catalog
   ├─ calls MCP tools  "nervo mcp"     ← search rules and patterns, lint files
   └─ runs hooks       "nervo hook …"  ← lint every UI file it writes; check the floor before it stops
                               │
                               ▼  every part writes signals to
                    .nervo/events.jsonl   (per project, git-ignored)
                               │
                               ▼  tailed by
                    nervo view  →  http://127.0.0.1:<port>  →  live nerve map
```

There is **no background daemon**. Each entry point (hook, MCP server, CLI, viewer) is a short or session-long process using the same library, and they all share one append-only event log per project. That's enough for a live, multi-process "nervous system" on your machine.

## Regions and organs

| Region | Organs (examples) | Job |
|---|---|---|
| Brainstem | supervisor, heart, vital-sign monitor, config | Keep parts alive. Turn heartbeats and errors into health colours |
| Spinal cord | event bus, event log | Route typed signals. Keep the log |
| Senses | Claude Code hook sensor, file watcher *(later)*, render capture *(later)*, reference study *(later)* | Turn the outside world into signals |
| Reflexes | design linter, floor gate | Deterministic checks, no AI |
| Memory | rule catalog, patterns, scaffolds, session memory | Long-term knowledge, curated and reviewed |
| Thalamus | MCP server | Give Claude Code only the relevant rules, to keep context small |
| Cortex | Claude Code | Reasoning and generation |
| Motor | init writer, scaffolder | Actions: write files, create projects |
| Immune system | manifest validator, quarantine, signatures *(later)*, sandbox *(later)* | Separate trusted core code from third-party code |
| Cerebellum | intended-vs-rendered comparison *(later)* | Feedback and correction |

In code, everything has a plain name (`EventBus`, `Linter`, `HealthMonitor`). The biology name only appears in metadata and on the map.

## Signals and nerves

Every event is a **signal** with the same envelope:

```ts
{ v: 1, id: "<ULID>", ts: "<ISO time>", nerve: "lint.finding", source: "reflex.linter",
  traceId: "<groups one chain of cause and effect>", parentId?: "<cause>", payload: { … } }
```

Each **nerve** (for example `cc.file.written`, `lint.finding`, `health.beat`, `pain.error`) has its own schema, validated with Zod. Signals are discrete, typed and traceable. The map can show the whole chain from "Claude wrote a file" to "a floor finding was fixed".

## Health

| Colour | Meaning |
|---|---|
| green | healthy and active |
| blue | healthy and idle |
| amber | degraded (slow, a few recoverable errors, a missed heartbeat) |
| red | failed or quarantined |
| gray | unknown: no data. Never shown as green without data |

The map always pairs colour with a text label and a shape.

## The rule catalog

Each rule lives in its own YAML file (`catalog/rules/<area>/<id>.yaml`) with an id, a title, an area, a severity (`floor` / `reflex` / `polish`), the modes it applies to (`persuade`, `operate`, `read`, `experience`), why it exists, do and don't lists, a check (`static`, `render` or `judge`), primary sources, and good and bad test fixtures. A build step validates the catalog and **generates** the skill reference files, the review checklist, the linter registry and the docs pages. CI fails if any generated file is out of date.

## Plugins ("organs") *(later)*

Third-party organs declare a manifest (`organ.json`) with the nerves they read and write and the permissions they need. They run **outside** the core process:

- **Developer mode** builds a new organ as a separate package and runs it in a child process with Node.js permission flags generated from its manifest. These are guard rails, not a security boundary, and are labelled that way.
- **Registry organs** are reviewed by a human through a pull request, with provenance checks.
- **Untrusted organs** will run in a WebAssembly sandbox where the host grants only the declared capabilities.

The official core is protected by GitHub review, CI and signed releases with provenance, not by secret keys in code.

## Security basics

- No network calls in core code paths. No install scripts. A minimal set of runtime dependencies.
- The viewer server listens on `127.0.0.1` only, uses a random port, checks the `Host` header, and is read-only.
- Hooks fail open and never block Claude Code because of a Nervo bug.
- Nervo never writes outside your project, and never changes your global Claude Code settings by itself.

## Tech stack (v0.1)

Node.js ≥ 22, TypeScript, Zod, YAML, the official MCP TypeScript SDK, sigma.js + graphology (viewer), Vite, Vitest, Biome, Changesets. Hosting: GitHub (repo, Actions, Pages, Releases) and the npm registry only.
