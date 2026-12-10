# Third-party material

Nervo's code, rules and patterns are original work under the [MIT License](../LICENSE). This file lists any third-party material that is included in the repository or the published package, with its license.

| Material | Where | License | Source | Notes |
|---|---|---|---|---|
| Contributor Covenant 2.1 | `CODE_OF_CONDUCT.md` | CC BY 4.0 | https://www.contributor-covenant.org/version/2/1/code_of_conduct/ | Adapted: contact method filled in. Attribution kept in the file |

Runtime and development dependencies are installed from npm under their own licenses and are not copied into this repository.

The MCP server in `src/thalamus/` is written from the public Model Context Protocol specification; no SDK code is copied. The official `@modelcontextprotocol/sdk` (MIT, checked on npm 2026-12-10) is a development dependency, used only by tests to check that the server works with a real MCP client.

`jsdom` (MIT, checked on npm 2026-12-10) is a development dependency, used only by `test/viewer-app.test.ts` to drive the viewer in a simulated browser. The only development dependencies that aren't under a permissive licence are `lightningcss` and its platform binary (MPL-2.0), which come in through Vitest's build tooling. They are used unmodified and never shipped.
