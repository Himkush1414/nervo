# Nervo

**World Nervous System (WNS): a package that gives Claude Code pro-level design patterns for building websites and apps.**

> Status: in development, nothing released yet. The first release (v0.1.0) will be a GitHub Release.
> The npm package name will be `nervo-wns` (the name `nervo` is taken on npm).

## What works today (from source)

- `nervo rules`: search and read the 30 design rules (12 floor, 14 reflex, 4 polish).
- `nervo lint [paths]`: checks HTML, JSX/TSX, CSS and `design.tokens.json` against the static rules.
- A Claude Code plugin: the `nervo-design` skill, a hook that lints each UI file Claude writes, and a
  floor check before Claude finishes its turn.

## Use with Claude Code

After the first release:

```
/plugin marketplace add Himkush1414/nervo
/plugin install nervo@nervo
```

Until then, from a clone: `npm ci && npm run build`, then start Claude Code with `claude --plugin-dir /path/to/nervo`.

## Learn more

- [Vision](docs/VISION.md): what Nervo is and the honest rating of every feature
- [Architecture](docs/ARCHITECTURE.md): how the parts fit together
- [Roadmap](docs/ROADMAP.md): milestones and exit criteria

## License

[MIT](LICENSE)
