# Nervo console design (v2)

The rules every screen of the Nervo console follows: the 3D nerve map, the Brain Core, panels, the chat box, and later the phone app. The design is Nervo's own. It borrows no film or game interface, asset or layout. Values in `style.css` and in the 3D code come from this file. A change to a colour or size starts here.

## 1. Idea

A dark observation deck looking into a living body. The anatomy and the signals are the light sources. The interface is thin hairlines and quiet glass that steps back until something happens. Glow means *alive right now*: a signal, the mind core, the focused control. Nothing static glows.

## 2. Space

| Token | Value | Use |
|---|---|---|
| `--bg` | `#030509` | page and stage ground (near black, slightly blue) |
| `--surface` | `#0a0e16` | opaque panels, and the value glass settles on over the ground |
| `--glass` | `rgb(9 13 21 / 62%)` + 14 px blur | floating panels over the 3D stage |
| `--line` | `#2b3442` | hairline separators on opaque surfaces |
| `--glass-line` | `rgb(160 200 255 / 14%)` | panel edges over the stage |
| `--glass-hi` | `inset 0 1px 0 rgb(255 255 255 / 6%)` | the top edge light of a glass panel |

- The stage has a soft vignette: a radial fade from the centre to pure black at the corners.
- No drop shadows, except glow on live things.
- The console is dark by design. A light colour scheme is not offered, because the anatomy and the glow rules need a dark ground. *High contrast* (see 8) is the accessibility mode.

## 3. Colour has a job

| Token | Value | Job |
|---|---|---|
| `--ember` | `#ff7a1a` | the hero: the mind core, the primary action, "now", the replay head, focus rings |
| `--ember-hot` | `#ffd2a1` | the white-hot centre of the ember |
| `--cyan` | `#4fe3ff` | sensing and information: afferent pulses (towards the brain), the Think region, links |
| `--violet` | `#a98bff` | memory and relay: efferent pulses (away from the brain), the Remember region |
| `--green` | `#5bea9a` | healthy and connected, the Sense region |
| `--amber` | `#ffb547` | warning |
| `--red` | `#ff4d5e` | failing |
| `--magenta` | `#ff7ac8` | the Act region (limbs and tools) |
| `--text` | `#eaf2ff` | primary text |
| `--muted` | `#9aa8bc` | secondary text (at least 7:1 on the ground) |
| `--faint` | `#5e6b7e` | decoration only: ticks, rules, disabled outlines. Never text |

**Anatomy:** nerves are white-gold `#ffe2a8` at the core, amber `#ffb547` at the trunks, with cyan light flowing along them. Arteries are `#ff3d5a` and veins `#3e6bff`, a second colour family that never reads as a health colour. Bone is cold white `#d6ebff`. The brain is ice blue `#8fd9ff`.

A colour never carries meaning alone (section 7).

## 4. Type

| Family | Use |
|---|---|
| Space Grotesk | display, HUD labels, numbers in the HUD |
| Inter | body text, controls |
| JetBrains Mono | data, timestamps, keys, ids |

- **Scale (px):** 11 · 12 · 13 · 16 · 18 · 24 · 32 · 44. Body text is 16 px. Nervo's own type rules allow at most 8 sizes.
- **Line height:** 1.2 for display, 1.5 for body.
- **HUD labels:** uppercase, tracking +0.18em, 11–12 px, weight 600. Nothing is smaller than 11 px.
- Numbers use tabular figures.

## 5. Grid and shape

- **Spacing:** a 4 px base. The steps are 4 · 8 · 12 · 16 · 24 · 32.
- **Panel padding:** 16 px, or 20 px on large screens.
- **Corner radius:** 6 px for controls and 14 px for panels.
- **Hit targets:** at least 32 px on the desktop, and 44 px for labels on the body.
- **Icons:** Nervo's own line icons, 1.5 px stroke in a 20 px box, inline SVG with `currentColor`.

## 6. Motion

| Token | Value | Use |
|---|---|---|
| `--ease` | `cubic-bezier(0.16, 1, 0.3, 1)` | every panel and control |
| `--dur-1` | 140 ms | hover, press |
| `--dur-2` | 280 ms | panels in and out |
| `--dur-3` | 420 ms | sheets, the boot sequence steps |
| camera glide | 650 ms, cubic ease-out | focus, reset |
| breathing | 4.2 s period | the idle mind core |
| HUD rings | 40–90 s per turn | Brain Core orbits |

**Reduced motion** (the system setting, or *Motion* off in the Lens):
- no rotation, breathing or flowing light;
- pulses become a brief glow along the whole path;
- transitions are instant.

## 7. States: shape plus word

| State | Shape | Word |
|---|---|---|
| connected | solid ring or filled glyph | LIVE / CONNECTED |
| planned | dashed ring | PLANNED |
| simulated | hatched fill | SIMULATED |
| offline | hollow ring | OFFLINE |
| failing | ✕ | FAILING |

Health glyphs are: ● active · • idle · ◐ warning · ✕ failing · ○ no data.

## 8. Contrast

- Text is at least 4.5:1 against both `--bg` and `--surface`. Non-text parts are at least 3:1 (WCAG 1.4.3 and 1.4.11). `test/viewer.test.ts` checks the tokens.
- **High contrast** (Lens switch, or on by default when the system asks for more contrast):
  - solid panels, with no glass;
  - 2 px borders;
  - muted text raised to at least 7:1.

## 9. Components

- **Rail:** 76 px on the left. It holds the brand glyph, the views as icon plus label, and Search and Keys at the bottom. The active view has an ember hairline on the left edge, with an ember icon.
- **Top bar:** the project, a status pill (shape plus word), live counts as a HUD row, the activity waveform (real data only; a flat line with "IDLE" when nothing happens), and actions.
- **Lens:** a floating glass panel at the top right. It holds layer rows (name, switch, opacity), Show switches, and Ask chips.
- **Organ file:** a glass sheet from the right. The header has the state badge, and sections are separated by hairlines.
- **Time strip:** one HUD line along the bottom. Tick marks every 5 minutes, hairline bars, and an ember replay head.
- **Brain Core:** floats over the stage with no box. It is the real brain as a point cloud, with filaments between parts, orbiting rings, an ember core, depth fog and drifting particles. The node labels are real buttons.
- **Empty state:** one line glyph, one sentence saying what is missing, and the one command that fixes it.
- **Dialogs** (Keys, Command palette): glass, centred, 12 vh from the top. Esc closes them.

## 10. Data honesty

- Every moving or glowing thing is driven by real data: signals, rates or, later, audio amplitude.
- Demo data is labelled SIMULATED on screen.
- Paths Nervo generates are labelled approximate.
