<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Rules

30 rules: 12 floor, 14 reflex, 4 polish.

- **floor**: never break. A floor finding means the work isn't done.
- **reflex**: a default a good designer follows. Overrule it only with a written reason (`nervo-waive`).
- **polish**: advisory.

## Accessibility

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [Text has enough contrast with its background](a11y-contrast-text.md) `a11y-contrast-text` | floor | all | static |
| [Controls and their borders are visible](a11y-contrast-ui.md) `a11y-contrast-ui` | floor | all | static |
| [Keyboard focus is always visible](a11y-focus-visible.md) `a11y-focus-visible` | floor | all | static |
| [Every image has a text alternative](a11y-img-alt.md) `a11y-img-alt` | floor | all | static |
| [Form fields have real labels](a11y-label-inputs.md) `a11y-label-inputs` | floor | all | static |
| [The page declares its language](a11y-lang-attr.md) `a11y-lang-attr` | floor | all | static |
| [Click and tap targets are at least 24 by 24 pixels](a11y-target-size.md) `a11y-target-size` | floor | all | static |
| [Headings form an outline without gaps](a11y-heading-order.md) `a11y-heading-order` | reflex | all | static |

## Motion

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [Animation respects the reduced-motion setting](motion-reduced-motion.md) `motion-reduced-motion` | floor | all | static |
| [No endless decorative animation](motion-no-infinite-decoration.md) `motion-no-infinite-decoration` | reflex | all | static |
| [Interface transitions take 100 to 500 milliseconds](motion-duration-range.md) `motion-duration-range` | polish | all | static |

## Typography

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [Body text lines stay a comfortable length](type-line-length.md) `type-line-length` | reflex | read, persuade | static |
| [Body text is at least 16 pixels and can scale](type-min-body-size.md) `type-min-body-size` | reflex | all | static |
| [At most two typefaces, plus one for code](type-max-two-families.md) `type-max-two-families` | polish | all | static |
| [Font sizes come from one scale](type-scale-consistent.md) `type-scale-consistent` | polish | all | static |

## Colour

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [Colour is never the only signal](color-not-only-signal.md) `color-not-only-signal` | floor | all | judge |
| [Components use colour tokens, not raw values](color-tokens-not-hex.md) `color-tokens-not-hex` | reflex | all | static |

## Design tokens

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [The tokens file follows the DTCG format](tokens-dtcg-valid.md) `tokens-dtcg-valid` | floor | all | static |
| [Spacing comes from the spacing scale](tokens-space-scale.md) `tokens-space-scale` | reflex | all | static |

## Effects

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [No coloured glow as decoration](fx-no-decorative-glow.md) `fx-no-decorative-glow` | reflex | all | static |
| [Gradient text only with a stated reason](fx-no-gradient-text-default.md) `fx-no-gradient-text-default` | reflex | all | static |

## Layout

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [No sideways scrolling on a 320 pixel wide screen](layout-no-horizontal-scroll.md) `layout-no-horizontal-scroll` | floor | all | render |
| [No cards inside cards](layout-no-nested-cards.md) `layout-no-nested-cards` | reflex | all | static |
| [One primary action per view](layout-one-primary-action.md) `layout-one-primary-action` | reflex | persuade | judge |

## Content

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [No invented facts, numbers or testimonials](content-no-invented-facts.md) `content-no-invented-facts` | floor | all | static |
| [Buttons and links say what they do](content-action-labels.md) `content-action-labels` | reflex | all | static |

## States

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [Data views design their empty, error and loading states](states-empty-error-loading.md) `states-empty-error-loading` | reflex | operate | judge |
| [Interactive elements style every state](states-interactive-complete.md) `states-interactive-complete` | reflex | all | static |

## Performance

| Rule | Severity | Modes | Check |
|---|---|---|---|
| [Images reserve their space before they load](perf-img-dimensions.md) `perf-img-dimensions` | reflex | all | static |
| [Web fonts don't hide text while loading](perf-font-display.md) `perf-font-display` | polish | all | static |
