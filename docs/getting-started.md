# Getting started

Nervo gives Claude Code design rules, a linter that checks UI as it's written,
and a live map of what's happening. This page takes about five minutes.

You need **Node.js 22 or newer** and **Claude Code**.

## 1. Install the CLI

Nervo isn't on npm yet. Install it from the GitHub release:

```sh
npm install -g https://github.com/Himkush1414/nervo/releases/download/v0.1.0/nervo-wns-0.1.0.tgz
nervo --version
```

## 2. Install the Claude Code plugin

Inside Claude Code:

```
/plugin marketplace add Himkush1414/nervo
/plugin install nervo@nervo
```

The plugin brings four things:

- the **nervo-design skill**, which Claude loads when it builds or reviews UI;
- a **hook after every edit** that lints the UI file Claude just wrote and shows it the findings;
- a **floor check** when Claude tries to finish: if a file it wrote this session still breaks a floor rule, Claude is asked once to fix it;
- an **MCP server** with tools to search rules and patterns, lint files and read your design tokens.

Nervo never changes Claude Code's settings itself. Remove it any time with `/plugin uninstall nervo@nervo`.

## 3. Set up your project

In an existing project:

```sh
nervo init
```

This adds `nervo.config.json`, `design.tokens.json`, `DESIGN.md`, `PRODUCT.md` and a
`.nervo/` folder (ignored by git). It never overwrites a file you already have.

Or start a new project that passes the floor rules from the first line:

```sh
nervo new next-app my-app      # Next.js + Tailwind CSS
nervo new static-site my-site  # plain HTML and CSS
```

Then fill in **PRODUCT.md** (who it's for, what it must not claim) and **DESIGN.md**
(how it should feel). Claude reads both before building UI.

## 4. Build with Claude Code

Ask for UI as usual. When Claude writes a file that breaks a rule, it sees something like:

```
Nervo design check of src/app/page.tsx: 1 floor issue(s).
- src/app/page.tsx:12:7 floor a11y-img-alt: Image has no alt attribute. Fix: Add alt="…"
```

and fixes it. You can run the same check yourself:

```sh
nervo lint            # the files listed in nervo.config.json "include"
nervo lint src/app    # a folder or file
nervo lint --json     # for scripts and CI
```

Exit codes: `0` nothing failing, `1` failing findings, `2` a usage or config error.

## 5. Watch the nerve map

```sh
nervo view
```

Open the address it prints (`http://127.0.0.1:…`). You'll see Claude Code, the hooks,
the linter and the MCP server light up as signals travel between them. It runs only on
your computer.

- The map is a drawn nervous system: each organ sits where its job lives in the body (the hooks in the hand, the linter in the spinal cord), and signals travel along real nerve routes.
- **Click an organ** (or focus it and press Enter) to zoom to it and open its **Organ file**: what it does, its health, the nerves it uses, and its recent events.
- **Ctrl K** (⌘ K on a Mac) or **/** opens search, over organs, nerves, views and actions. Picking a nerve shows only its signals.
- The **Nervo Lens** panel hides or shows signal directions, labels and motion, and answers questions like "What needs attention?" from the signals on screen.
- The **time strip** at the bottom shows signals per minute over the last 30 minutes.
- Links can open a view or an organ directly: `#view=signals`, `#organ=reflex.linter`.

Everything on the map comes from your project's real event log. Nothing is simulated.

![The nerve map](assets/nerve-map-light.png)

## The three severities

| Severity | Meaning | Can it be waived? |
|---|---|---|
| **floor** | Accessibility, security and honesty basics. | Never. |
| **reflex** | Generic or careless defaults. | Yes, with a written reason. |
| **polish** | Advice. | It's only advice. |

Waive a reflex finding with a comment right above the code, giving a reason of at least
20 characters:

```css
/* nervo-waive motion-duration-range: hero intro is a deliberate slow reveal */
```

In JSX use `{/* nervo-waive <rule-id>: <reason> */}`, in HTML `<!-- nervo-waive <rule-id>: <reason> -->`.

## Look up rules

```sh
nervo rules                         # all 30
nervo rules search contrast
nervo rules show a11y-contrast-text
```

Every rule is also documented in [docs/rules](rules/README.md).

## nervo.config.json

```json
{
  "mode": "operate",
  "include": ["app/**", "src/**", "components/**"],
  "exclude": ["src/vendor/**"],
  "rules": { "motion-duration-range": "off" }
}
```

- `mode`: `persuade` (marketing), `operate` (apps), `read` (docs), `experience` (portfolios). A file can override it with `/* nervo-mode read */`.
- `rules`: turn a reflex or polish rule `off`, or change its severity. Floor rules can't be changed.

## If something is wrong

```sh
nervo doctor
```

It checks Node.js, the plugin files, your config, your tokens and the event log, and says what to fix.
