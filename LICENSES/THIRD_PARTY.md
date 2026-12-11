# Third-party material

Nervo's code, rules and patterns are original work under the [MIT License](../LICENSE). This file lists any third-party material that is included in the repository or the published package, with its license.

| Material | Where | License | Source | Notes |
|---|---|---|---|---|
| Contributor Covenant 2.1 | `CODE_OF_CONDUCT.md` | CC BY 4.0 | https://www.contributor-covenant.org/version/2/1/code_of_conduct/ | Adapted: contact method filled in. Attribution kept in the file |
| Inter 4 (variable, Latin subset) | `viewer/fonts/inter.woff2` | SIL OFL 1.1 | https://github.com/rsms/inter, via `@fontsource-variable/inter` 5.3.1 | Unmodified; licence in `viewer/fonts/OFL-inter.txt`, shipped beside the font. No Reserved Font Name |
| Space Grotesk (variable, Latin subset) | `viewer/fonts/space-grotesk.woff2` | SIL OFL 1.1 | https://github.com/floriankarsten/space-grotesk, via `@fontsource-variable/space-grotesk` 5.3.1 | Unmodified; licence in `viewer/fonts/OFL-space-grotesk.txt`. No Reserved Font Name |
| JetBrains Mono (variable, Latin subset) | `viewer/fonts/jetbrains-mono.woff2` | SIL OFL 1.1 | https://github.com/JetBrains/JetBrainsMono, via `@fontsource-variable/jetbrains-mono` 5.3.1 | Unmodified; licence in `viewer/fonts/OFL-jetbrains-mono.txt`. No Reserved Font Name |

## Anatomy model (not in the repository or the package)

`nervo view` downloads its 3D body from the GitHub Release [`anatomy-v1`](https://github.com/Himkush1414/nervo/releases/tag/anatomy-v1) and checks each file's SHA-256 before use. The model is derived from **BodyParts3D** and is licensed separately from Nervo's code:

> BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), checked on the [official licence page](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) on 2026-12-10. The changes made to the data are listed in [`scripts/anatomy/LICENSE-ANATOMY.md`](../scripts/anatomy/LICENSE-ANATOMY.md), which also ships with the release, and are made by `scripts/anatomy/build.mjs`. The viewer's generated nerve network (`viewer/src/nerves.ts`) uses landmark positions from the model and is Nervo's own approximate drawing, not BodyParts3D data; `test/fixtures/anatomy-landmarks.json` holds 202 landmark centres and sizes derived from the model (CC BY 4.0, attributed in the file). `@gltf-transform/core`, `@gltf-transform/functions` (MIT) and `meshoptimizer` (MIT) are development dependencies used only by that script.

## Bundled into the viewer

`dist/viewer/body3d.js` (in the package) bundles **three.js** 0.187.0 (MIT, © 2010-2026 three.js authors), including its `GLTFLoader`, `OrbitControls`, `MeshSurfaceSampler` and the meshopt decoder from `examples/jsm` (meshoptimizer decoder, MIT, © Arseny Kapoulkine). The bundle keeps their licence notices at the end of the file. `three`, `@types/three` and `esbuild` (MIT) are development dependencies used to build it.

Runtime and development dependencies are installed from npm under their own licenses and are not copied into this repository.

The MCP server in `src/thalamus/` is written from the public Model Context Protocol specification; no SDK code is copied. The official `@modelcontextprotocol/sdk` (MIT, checked on npm 2026-12-10) is a development dependency, used only by tests to check that the server works with a real MCP client.

`jsdom` (MIT, checked on npm 2026-12-10) is a development dependency, used only by `test/viewer-app.test.ts` to drive the viewer in a simulated browser. The only development dependencies that aren't under a permissive licence are `lightningcss` and its platform binary (MPL-2.0), which come in through Vitest's build tooling. They are used unmodified and never shipped.
