# nervo-wns

## 0.1.0

### Minor Changes

- First release.
  
  - 30 design rules (12 floor, 14 reflex, 4 polish) and 10 UI patterns, written from scratch with sources, browsable with `nervo rules`.
  - `nervo lint` for HTML, JSX/TSX, CSS and DTCG design tokens: 26 static checks, waivers with written reasons, per-file modes, JSON output, about 100 ms per 500-line file.
  - Claude Code plugin: the `nervo-design` skill, a lint hook after every edit, a floor check before Claude finishes, and an MCP server with six read-only tools.
  - `nervo init` (config, contrast-checked tokens, DESIGN.md, PRODUCT.md; never overwrites) and `nervo new` with `next-app` and `static-site` scaffolds that pass every rule.
  - `nervo view`: a live nerve map on 127.0.0.1 showing organs, health and signals.
  - `nervo doctor` to check the setup.
