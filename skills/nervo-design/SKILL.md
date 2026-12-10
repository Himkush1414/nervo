---
name: nervo-design
description: Design rules for building, styling, reviewing or fixing any website, web app, landing page, dashboard, form, component or screen. Covers accessibility, colour, type, layout, motion, content, states and performance, with a linter that checks the work.
---

# Nervo design rules

You are building UI that real people will use. These rules are the floor and the
habits that separate careful work from generic output. A linter (Nervo's
"reflexes") checks the static rules after every edit you make to a UI file; you
handle what code can't check.

## 1. Before you build

1. Read `PRODUCT.md` and `DESIGN.md` if the project has them. They say who the
   product is for and what it should feel like.
2. If not, settle four things first, from the code or by asking: who uses this,
   what job they came to do, which mode fits, and what real content exists.
   Never invent facts, numbers, quotes, logos or testimonials.
3. Read `design.tokens.json` if it exists and use its tokens. Reuse the
   project's existing components before writing new ones.

## 2. Pick the mode

The mode is the visitor's situation. It decides which rules apply and how much
visual ambition is right. The project default is `mode` in `nervo.config.json`;
a file can override it with a comment: `/* nervo-mode operate */`.

- `persuade`: marketing and landing pages. One clear promise, one main action.
- `operate`: apps and dashboards. Density, speed, predictable controls.
- `read`: docs and articles. Comfortable measure, strong hierarchy, no noise.
- `experience`: portfolios and showcases. More expression, same floor.

## 3. The floor: never break these

Floor rules protect accessibility, security and honesty. They can't be waived or
turned off.

<!-- nervo:generated:start floor -->
- Text has enough contrast with its background (`a11y-contrast-text`)
- Controls and their borders are visible (`a11y-contrast-ui`)
- Keyboard focus is always visible (`a11y-focus-visible`)
- Every image has a text alternative (`a11y-img-alt`)
- Form fields have real labels (`a11y-label-inputs`)
- The page declares its language (`a11y-lang-attr`)
- Click and tap targets are at least 24 by 24 pixels (`a11y-target-size`)
- Animation respects the reduced-motion setting (`motion-reduced-motion`)
- Colour is never the only signal (`color-not-only-signal`)
- The tokens file follows the DTCG format (`tokens-dtcg-valid`)
- No sideways scrolling on a 320 pixel wide screen (`layout-no-horizontal-scroll`)
- No invented facts, numbers or testimonials (`content-no-invented-facts`)
<!-- nervo:generated:end -->

## 4. Reflexes: defaults to avoid

These catch the generic choices AI-built UI falls into. Fix them, or overrule one
on the record with a reason of at least 20 characters, right above the code it
covers:

```css
/* nervo-waive motion-duration-range: hero intro is a deliberate slow reveal */
```

In JSX use `{/* nervo-waive <rule-id>: <reason> */}`; in HTML use
`<!-- nervo-waive <rule-id>: <reason> -->`. Tell the user about every waiver.

<!-- nervo:generated:start reflex -->
- Headings form an outline without gaps (`a11y-heading-order`)
- No endless decorative animation (`motion-no-infinite-decoration`)
- Body text lines stay a comfortable length (`type-line-length`)
- Body text is at least 16 pixels and can scale (`type-min-body-size`)
- Components use colour tokens, not raw values (`color-tokens-not-hex`)
- Spacing comes from the spacing scale (`tokens-space-scale`)
- No coloured glow as decoration (`fx-no-decorative-glow`)
- Gradient text only with a stated reason (`fx-no-gradient-text-default`)
- No cards inside cards (`layout-no-nested-cards`)
- One primary action per view (`layout-one-primary-action`)
- Buttons and links say what they do (`content-action-labels`)
- Data views design their empty, error and loading states (`states-empty-error-loading`)
- Interactive elements style every state (`states-interactive-complete`)
- Images reserve their space before they load (`perf-img-dimensions`)
<!-- nervo:generated:end -->

## 5. Load details only when you need them

Each file below holds the full rules for one area (why, do, don't, what to check
by eye). Load the ones that match the task, not all of them.

<!-- nervo:generated:start references -->
- `references/a11y.md`: accessibility (8 rules)
- `references/motion.md`: motion (3 rules)
- `references/typography.md`: typography (4 rules)
- `references/color.md`: colour (2 rules)
- `references/tokens.md`: design tokens (2 rules)
- `references/effects.md`: effects (2 rules)
- `references/layout.md`: layout (3 rules)
- `references/content.md`: content (2 rules)
- `references/states.md`: states (2 rules)
- `references/performance.md`: performance (2 rules)
- `references/patterns.md`: 10 page and component patterns
- `references/checklist.md`: the review checklist
<!-- nervo:generated:end -->

## 6. While you write

- Colours, spacing, radii, shadows and durations come from tokens or CSS
  variables, not one-off literals.
- Every interactive element has hover, focus-visible, active and disabled
  states; every data view has loading, empty and error states.
- Use semantic HTML first (`button`, `a`, `label`, `nav`, `main`), ARIA second.
- Write copy that says what things do. No filler, no lorem ipsum, no fake data
  presented as real.

## 7. After each edit

The Nervo hook lints the file you just wrote. When it reports findings:

1. Fix every **floor** finding. These block finishing your turn.
2. Fix each **reflex** finding, or waive it with a real reason.
3. Consider **polish** suggestions; they are optional.

You can also run `nervo lint` (or `nervo lint <path>`) yourself, and look a rule
up with `nervo rules show <rule-id>`.

## 8. Before you say it's done

Go through `references/checklist.md`: it lists what a linter can't see, such as
whether alt text is meaningful or whether the page has one clear main action.
Report what you checked and what you could not check.
