# Nervo vision

**Nervo (World Nervous System) is a nervous system for AI-assisted building.**

Like the human nervous system, Nervo is made of specialised parts (senses, reflexes, memory, a brain, an immune system, a heart) connected by nerves, which are typed signal channels. The goal is that you can ask it to build websites, apps and software, and get **results that look like a professional designer made them** instead of generic "AI-looking" output.

## Where we start

The first version is deliberately small. It is a **knowledge-and-checks layer around Claude Code**:

- a **rule catalog**: design rules for layout, typography, colour, motion, accessibility, performance and content. Each rule has a fixed id, a severity, the reason it exists, primary sources, and (where possible) an automatic check;
- **reflexes**: a fast, deterministic linter that runs on every UI file Claude Code writes, with no AI involved;
- a **Claude Code plugin**: a design skill, an MCP server that answers rule and pattern questions, and hooks that feed findings back immediately;
- **project scaffolds** and a seed set of design patterns;
- a **live nerve map** (`nervo view`) that shows Nervo's parts and the signals flowing between them, coloured by health.

Everything is free and runs locally. There are no accounts, no paid APIs and no telemetry.

## Severities

| Severity | Meaning |
|---|---|
| **floor** | Never break: accessibility, honesty (no invented facts), broken layouts. A floor finding means the work isn't done. |
| **reflex** | A default a good designer follows. You may overrule it, but only with a written reason in the code. |
| **polish** | An advisory note. |

## Principles

1. Safety and honesty first. We never claim something was tested if it wasn't.
2. Free and local-first.
3. A small working core ships before bigger parts start.
4. One source of truth: rules are written once, and the skill text, checklists, lint rules and docs are generated from them.
5. Reflexes before cortex: if a deterministic check can do it, don't use an LLM.
6. Every part has a real job, inputs, outputs and a health signal. The biology names are labels, not decoration.
7. Original work only. Rules and patterns are written from scratch and cite primary sources such as WCAG, MDN and the W3C Design Tokens format.
8. The brief wins. Your stated design direction overrides Nervo's defaults, except for floor rules.

## Honest ratings

Every feature is marked **REALISTIC** (buildable now), **STRETCH** (possible with more time) or **MOONSHOT** (research that may never work). Examples:

| Feature | Rating |
|---|---|
| Rule catalog, linter, Claude Code plugin, scaffolds, 2D nerve map | REALISTIC |
| Render checks in a real browser, studying references into patterns | REALISTIC |
| Plugins ("organs") built in a developer mode, a community registry | REALISTIC |
| A learning loop that ranks patterns by real outcomes | STRETCH |
| A 3D nerve map, a local voice interface, a strong WASM sandbox for untrusted plugins | STRETCH |
| Own trained large models, "consciousness-like" behaviour, an anatomically accurate body | MOONSHOT |

Moonshots are a research track. They never block the core. Nervo will never claim to be conscious.

See [ARCHITECTURE.md](ARCHITECTURE.md) for how it works and [ROADMAP.md](ROADMAP.md) for the plan.
