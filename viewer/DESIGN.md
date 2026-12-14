# Nervo console design (V3)

These are the rules every Nervo screen follows: the living figure, the Brain Core, the history view, the data pages, chat, and later the phone app. The design is Nervo's own. It takes the structure and density of professional analytics consoles and of minimal dark AI apps, with Nervo's own colours, icons and names. It copies no product's branding and no film or game interface. Values in `style.css` and in the 3D code come from this file, so a change to a colour or size starts here.

## 1. Idea

A camera looking at a living figure made of light, with professional instruments floating on glass in front of it. The figure and the data are the light sources. The interface is hairlines and quiet glass. Glow means *alive right now*: a real signal, the chest core, a focused control. Nothing static glows, and text never glows.

## 2. Space and surfaces

**The scene.** One full-bleed WebGL scene sits behind the whole app. It is framed like a camera shot: the figure is centred and large, with a soft vignette, depth of field on the far rings, a slow camera drift and bloom.

There are two kinds of page:
- **Scene pages** (Body, Brain, History) keep the centre of the figure clear. Panels sit at the edges.
- **Data pages** (Overview, Signals, Chat, Settings) open a glass workspace over the scene. The scene dims and renders at reduced resolution, or pauses in Low-power mode.

**Glass.** Glass panels follow these rules:
- Every glass panel is translucent `--glass` with `--glass-blur` (18 px, saturate 140 %), a 1 px `--glass-line` hairline edge, the `--glass-hi` top-edge light and the soft `--shadow`.
- At most two blurred layers are on screen at once. A dialog over a panel makes the panel solid.
- **Bars** (the rail, the top bar and the time strip) are dense glass without blur (`--bar`, 90 % in dark). They sit over the scene all the time, so blurring them would cost every frame.
- **Safe area:** the scene fills the window, but its canvas, labels and tools keep inside `--rail-w`, `--top-h` and `--strip-h`, so a bar never cuts the figure. The app measures the bars.
- Panels become solid (`--glass-solid`) when `backdrop-filter` is unsupported, in Low-power mode and in High contrast.

| Token | Dark (default) | Light | Use |
|---|---|---|---|
| `--bg` | `#02040a` | `#eef2f8` | page ground |
| `--surface` | `#0b1019` | `#f9fbfe` | opaque panels, chart surface |
| `--surface-2` | `#111827` | `#eef2f8` | raised rows, inputs |
| `--line` | `#2b3442` | `#c3ccda` | hairlines on opaque surfaces |
| `--glass` | `rgb(12 17 27 / 58%)` | `rgb(255 255 255 / 66%)` | floating panels |
| `--glass-line` | `rgb(170 205 255 / 16%)` | `rgb(20 40 80 / 14%)` | panel edges |

**Light mode** is optional and is chosen in Appearance; it never follows the OS on its own. In light mode the 3D scene stays dark inside its own framed viewport, because additive light needs a dark ground. Only the chrome and the data pages turn light.

**The figure** (the default Body look, `viewer/src/figure.ts`):
- It's built from the real BodyParts3D skin and arm bones, not drawn by hand. The rig (shoulder, elbow, wrist, fingertips, C7, L5) is measured from bone vertices.
- A smooth rigid pose bends the elbows and swings the forearms out. Because the model's palms face forward at rest, the bend turns them up and toward the viewer. The hands are scaled 1.2× about the wrist.
- The head is smoothed onto an egg-shaped, faceless form. The body is cut at the waist and fades into light.
- Threads are walked across the skin, following the limbs and running out from the chest core. They're lifted a few millimetres so the body has volume. A dim capillary web fills between them, and rays leave the core. Joins that would stretch once posed are never made.
- Light comes from the rim (edges bright, centre darker), with additive blending and extra bloom. The palette is electric blue first, with azure, cyan and violet accents; the hands are violet.
- The core glows with the real signal rate. A narrow beam rises from the crown. Nothing on the body moves unless a real signal does.
- Bones are posed points and off by default. Nerves, vessels, the brain and organs belong to the Anatomy X-ray and Nerve focus looks.

**Orbital rings** (`viewer/src/rings.ts`, drawn in the figure look):
- Each ring is one real system: Claude Code, MCP, the linter, hooks, the event log, the chat brain, rules and patterns, the note writer, project setup, the scaffolder and the CLI.
- A ring passes exactly through its organ's place on the figure; that node is the organ. It's centred at the node's height and a little behind it, so each orbit is wide, flat and tilted.
- Beads run along each ring, with smaller, dimmer beads on the far side for depth.
- A white-hot pulse runs once round a ring **only on a real signal** of that system. The event log ring takes every signal. The ring's brightness follows that organ's real rate. Under reduced motion the ring brightens briefly instead.
- Planned systems (Storage, Phone app) are faint dashed rings that never pulse. Planned Brain Core parts float as hollow orbs.
- Hover names a ring. A click opens its organ, or Signals or Chat for the hub rings. Planned ones open nothing; the hover says they aren't built yet.

## 3. Colour has a job

**Round 5 B / round 6: the interface is neutral.** Panels, bars, menus, buttons and text are near-black, grey and white. Colour appears only in the scene (figure, rings, nerves, Brain Core), in thin chart lines (`--series-*`) and in small status dots and badges (health, SIMULATED). Surfaces: `--surface #0f1012`, `--surface-2 #17181b`, text `#ececee` / muted `#a3a6ad`, hairlines white at 9 to 10 %.

| Token | Dark | Job |
|---|---|---|
| `--accent` | `#e4e6ea` | near-white emphasis: the primary action, the current page, focus rings, links (was electric blue before round 6) |
| `--accent-hot` | `#cfe3ff` | the white-hot centre of the accent (the chest core, active text on the accent) |
| `--now` | `#ffb547` | amber: "now", the replay head, live deltas being written |
| `--blue` | `#4d8dff` | the figure's filaments (dominant scene hue) |
| `--cyan` | `#4fe3ff` | sensing: afferent pulses (towards the brain) |
| `--teal` | `#2fd9b4` | accent rings (scene only) |
| `--violet` | `#a98bff` | memory and relay: efferent pulses, palms |
| `--magenta` | `#ff7ac8` | the Act region (limbs and tools) |
| `--health-*` | green, blue, amber, red, gray | health states, always with a shape and a word (section 7) |
| `--text` / `--muted` | `#e8eefb` / `#9eabbf` | primary and secondary text (muted at least 7:1) |
| `--faint` | `#5e6b7e` | decoration only: ticks, rules. Never text |

**Scene palette.** The figure uses these colours:
- Filaments are electric blue, with cyan-white near the chest core and blue-violet rims on the palms.
- Rings are amber, teal-green, violet and blue on pure black.
- The figure never shows red or realistic veins. Red only means failing.
- Bones are off by default. When switched on they are cold white `#d6ebff`. The brain is ice blue `#8fd9ff`.

A colour never carries meaning alone (section 7).

## 4. Type

- **One family: Inter** (SIL OFL 1.1, bundled). Code and ids use the system monospace stack, which is not bundled.
- **Base 14 px** for the dense console. This was the owner's decision; it is waived in Nervo's own lint with that reason. Labels are 11–12 px and never smaller than 11 px.
- **Scale (px):** 11 · 12 · 13 · 14 · 16 · 20 · 24 · 32, with 1.2 line height for headings and 1.5 for body text.
- **Numbers use tabular figures everywhere**, KPI values included. This was the owner's choice, so digits do not jitter as live numbers change.
- Section labels are sentence case, 12 px, weight 600, with light tracking. Uppercase is used only for state words (LIVE, PLANNED, SIMULATED).
- All text can be selected and copied.

## 5. Grid, shape and icons

- **Spacing:** a 4 px base, with steps of 4 · 8 · 12 · 16 · 24 · 32.
- **Radius:** 8 px for controls and 14 px for panels. Pills are fully rounded.
- **Hit targets:** at least 32 px on the desktop and 44 px on touch.
- **Icons:** one set, **Lucide** (ISC, with the Feather-derived icons under MIT), bundled as `icons.svg` with only the icons used (`scripts/icons/used.txt`). Strokes are 1.5 px: 1.8 units on Lucide's 24-unit grid at 20 px. Icons use `currentColor` and are drawn with `<svg class="icon"><use href="icons.svg#i-name"/></svg>`. There are no hand-drawn or cartoon icons. The Nervo brand mark is the only custom drawing.

## 6. Motion

| Token | Value | Use |
|---|---|---|
| `--ease` | `cubic-bezier(0.16, 1, 0.3, 1)` | every panel and control |
| `--dur-1` / `--dur-2` / `--dur-3` | 140 / 280 / 420 ms | hover · panels · sheets |
| camera drift | about 60 s per slow loop, a few degrees | the scene at rest |
| camera glide | 650 ms, cubic ease-out | focus, reset, dive-in |
| breathing | 4.2 s | the chest core at rest |
| `--spring` / `--spring-dur` | damped spring, ratio 0.82 (about 1 % overshoot), sampled into `linear()`; 520 ms | the notch opening, its quick actions, panels that grow |

**Reduced motion** (the system setting, or Motion off): no drift, rotation, breathing or flowing light. Pulses become a brief glow along the whole path, and transitions are instant.

**Performance:** adaptive resolution keeps 60 fps. Resolution drops when frames take longer than 20 ms for 2 s and rises again below 12 ms. **Low-power mode** turns off bloom and blur, caps the frame rate at 30 fps and renders at device pixel ratio 1.

## 7. States: shape plus word

| State | Shape | Word |
|---|---|---|
| connected | solid ring or filled glyph | LIVE / CONNECTED |
| planned | dashed ring, never pulses | PLANNED |
| simulated | hatched fill | SIMULATED |
| offline | hollow ring | OFFLINE |
| failing | ✕ | FAILING |

Health glyphs are: ● active · • idle · ◐ warning · ✕ failing · ○ no data.

## 8. Charts

Charts use real data only: signals, lint runs, findings, MCP calls, chat usage, and PR and test history. They are drawn with Nervo's own SVG module. A chart with no data shows a designed empty state, never a fake curve.

- **Series colours** follow the validated reference order: blue, orange, aqua, yellow, magenta, green, violet, red (`--series-1…8`). There are separate dark and light steps. They were checked with the dataviz validator on 2026-12-12:
  - dark on `#0b1019`: all checks pass, worst adjacent CVD ΔE 10.1.
  - light on `#f7f9fc`: all checks pass, but four slots fall below 3:1, so every light chart has visible labels or a table view.
- Categorical colours are assigned in that fixed order and never cycled. A colour follows the entity, never its rank. Scatter-like forms use at most three series.
- **Line:** a 2 px smooth (monotone) curve, a gradient fill fading from about 18 % to transparent, a faint dotted grid (the owner's choice; `--grid`), small axis labels in `--muted` at 11 px with tabular figures, and shaded idle bands where nothing happened.
- **Hover is part of the chart:** a crosshair that snaps to the nearest point, with one tooltip listing every series (value first, then a short line key). Bars and cells have their own hit area of at least 24 px. Focus shows the same details as hover.
- **Bars** are at most 24 px thick, with 4 px rounded data ends that are square at the baseline and a 2 px surface gap. **Donut and radial** charts have segmented arcs with 2 px gaps and a centre label. **Gauges** are segmented. **Sparklines** carry 12 points, with the current period in the accent.
- One axis per chart, never two. A legend appears for two or more series. Text uses text tokens, never the series colour.
- Glow is restrained and on lines only (a drop shadow on the stroke). Text never glows. Text reaches 4.5:1.
- Every chart has a table view, either one click away or as the table below it.

## 9. Components

- **Dock** (round 6; replaces the rail): a floating glass column at the left centre (a bar along the bottom under 900 px). Icons only; each name appears beside its icon on hover or focus and stays the button's accessible name. Icons grow under the pointer: 1.35× right under it, falling off as cos² over two items, transform only, off with reduced motion; the dock swells so the largest keeps its room. The current page is a white icon on a faint plate with a small mark at the dock's edge. Body's looks fly out beside it. Create (+) sits on top.
- **Notch** (round 6; replaces the top bar): one glass pill hanging from the top edge, centred, with concave "shoulders". Collapsed: status dot plus word, the activity wave, the notification count. Hover about 0.2 s to peek, click to keep it open; it springs wider into quick actions (Search, Chat, Pause, Lens, Appearance, Refresh, Help), the five newest real signals and notifications. Esc, a click outside or leaving a peek closes it. No avatar and no breadcrumb: Nervo has no accounts, and the tab title names the page.
- **Default screen** (round 5 B): only the figure with its rings, the dock, the command bar, the notch, and the small BodyParts3D credit (CC BY 4.0 requires it). Everything else opens on demand: the Brain panel (dock), the last 30 minutes with Replay (notch), the Lens (notch), pages (dock). Organ labels show only for the selected, hovered or focused organ unless the Lens turns on "All labels".
- **The brain on the figure:** a click inside the brain's outline opens the Brain panel (the camera stays). It wins over rings that cross the head and over the Cortex node there; Cortex opens from its ring line, its label or search.
- **Floating panels** (Brain, Last 30 min, Appearance): drag by the header; pin and close at its end. A panel dropped over the figure's centre (a middle column, 15 to 80 % down) is pushed out to the side it was dropped on; each remembers its place and pin. Pinned panels stay open through Esc and other panels.
- **Command bar:** the search pill floats at the bottom centre (Ctrl+K or / opens the command palette).
- **Glass layers** (`--pane*` tokens), back to front: backdrop blur, a neutral near-black tint, a faint top sheen, a 1 px white hairline at 9 %, a soft drop shadow, then content. No coloured fills or borders on panels.
- **Page header:** the title and a date-range control (‹ ›, presets Today, 7 days, 30 days and Custom, plus "compare with previous period").
- **KPI cards:** a big number; a label with a dotted underline that shows its definition; a delta against the previous period with an arrow and a word; a sparkline. Clicking a card switches the main chart to that metric, and the selected card is highlighted.
- **Tables:** dense rows (32 px); sortable columns with a sticky header; row hover; status dots; in-cell data bars; a filter row with an "Add filter" chip; a toolbar with icon-over-label actions (Columns, Download, Expand, More); a totals row.
- **Chat:** a centred composer with a model selector, a context chip, a slash menu and an @ menu, plus a conversation list. Replies render as sanitised Markdown with copyable code blocks. Model reasoning is collapsed.
- **Inspector:** a glass sheet from the right with a state badge, sections separated by hairlines, and the real file of the organ or system.
- **Loading and empty states:** skeleton loaders that keep the final layout; their shimmer runs only while data is loading and stops under reduced motion. An empty state is one icon, one sentence saying what is missing, and the one command that fixes it.
- **Focus:** always visible, as a 2 px accent ring with an offset.
- **Dialogs** (Keys, Command palette): glass, centred, 12 vh from the top. Esc closes them.

## 10. Accessibility

- Text is at least 4.5:1 and non-text parts at least 3:1, in both themes. `test/viewer.test.ts` checks the tokens.
- **High contrast** (a switch, or on by default when the system asks for more contrast) gives solid panels, 2 px borders and muted text at 7:1 or more.
- Everything works by keyboard, and every chart has a table view.

## 11. Data honesty

- Every moving or glowing thing is driven by real data: signals, rates or, later, audio amplitude. Pulses happen only on real events.
- Demo data is labelled SIMULATED on screen. Paths Nervo generates are labelled approximate. History views say "shows real history".
- Planned systems are faint dashed ghosts that never pulse.
