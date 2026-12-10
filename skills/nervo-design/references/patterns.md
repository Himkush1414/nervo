<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Patterns

## card-grid-varied-rhythm · persuade, read

**Card grid with a deliberate rhythm.** Rows of identical cards with an icon, a title and two lines each look generated and give the eye no place to start.

Decide which item matters most and give it more room or a different shape. Group the rest by meaning, keep spacing from the scale, and use one card style without nesting cards inside cards.

- Structure: featured-item → grouped-items → section-heading
- Rules: layout-no-nested-cards, tokens-space-scale, fx-no-decorative-glow, type-scale-consistent
- Avoid: Identical three-column feature grids with generic icons.
- Avoid: Glow or gradient effects to make cards stand out.

## dashboard-scan-first · operate

**Dashboard that answers the first question at a glance.** Dashboards that show every metric at the same size make people hunt for the one number they came for, and every chart competes for attention.

Put the two to four numbers that answer "is everything all right?" at the top with their trend and comparison period. Group details below by the question they answer, and give every chart a plain title that states what it shows.

- Structure: key-figures → status-summary → grouped-detail → filters → last-updated
- Rules: color-not-only-signal, states-empty-error-loading, a11y-contrast-text, type-scale-consistent
- Avoid: Gauges and 3D charts that hide the actual value.
- Avoid: Colour as the only sign that a number is good or bad.

## docs-reading-column · read

**Documentation page built around a reading column.** Long technical pages are tiring when lines run across the whole screen, the navigation scrolls away and there is no way to see where you are.

Hold the text to a column of about 65 characters, keep site navigation on one side and an outline of the current page on the other on wide screens, and let both collapse into menus on narrow screens. Code blocks scroll inside themselves instead of widening the page.

- Structure: site-nav → reading-column → page-outline → code-block → prev-next
- Rules: type-line-length, type-min-body-size, a11y-heading-order, layout-no-horizontal-scroll
- Avoid: Body text below 16px to fit more on screen.
- Avoid: Code blocks that push the whole page sideways.

## empty-state-next-step · operate

**Empty state that shows the next step.** New users start with nothing, and a blank list makes them wonder whether the product is broken or what they should do first.

Explain in one sentence what will appear here, and offer the one action that creates the first item. If it helps, show a small example or link to a short guide. Use the same layout as the filled state so nothing jumps later.

- Structure: illustration-optional → explanation → primary-action → help-link
- Rules: states-empty-error-loading, content-action-labels, layout-one-primary-action
- Avoid: A bare "No data" message.
- Avoid: Large decorative illustrations that push the action below the fold.

## footer-useful-links · persuade, read

**Footer that people actually use.** Footers are where people look for contact details, legal pages and the things they couldn't find in the header, yet many footers are a dense wall of links.

Group links under a few plain headings, put contact and support first, and include the legal and accessibility pages. Keep the text at body size with enough contrast.

- Structure: link-groups → contact → legal → language-switch
- Rules: a11y-contrast-text, a11y-target-size, content-action-labels, type-min-body-size
- Avoid: Tiny grey footer text.
- Avoid: Social icons without accessible names.

## form-inline-validation · operate

**Form that validates when it helps, not while typing.** Forms that shout errors on the first keystroke feel hostile, and forms that only check on submit send people hunting for what went wrong.

Keep labels above fields and visible at all times. Check a field when the person leaves it, show the message next to the field in words with an icon, and on submit move focus to a summary that links to each problem.

- Structure: label → field → hint → inline-error → error-summary → submit
- Rules: a11y-label-inputs, color-not-only-signal, a11y-focus-visible, a11y-target-size, content-action-labels
- Avoid: Placeholder text used as the label.
- Avoid: Errors shown only by a red border.

## hero-single-promise · persuade

**Hero with one promise and one action.** Visitors decide within seconds whether a page is for them. A hero that lists features, slogans and three buttons makes them work out the point themselves.

State the outcome the visitor gets in one headline, support it with one sentence that says who it is for and how, and offer one primary action. Put real proof, such as a named customer or a screenshot of the product, right below.

- Structure: headline → supporting-line → primary-action → secondary-link → proof
- Rules: layout-one-primary-action, content-no-invented-facts, a11y-contrast-text, type-line-length
- Avoid: Abstract headlines that could describe any product.
- Avoid: Placeholder proof such as invented logos or customer counts.

## modal-only-when-needed · operate

**Modal dialogs only when the task needs one.** Modals interrupt, trap focus and hide the context people need. They are often used for content that would work better inline or on its own page.

Use a modal only for a short, focused decision that blocks the current task, such as confirming a deletion. Give it a clear title, move focus into it, close it with Escape and return focus to where it came from.

- Structure: title → short-content → primary-action → cancel-action
- Rules: a11y-focus-visible, layout-one-primary-action, content-action-labels, motion-reduced-motion
- Avoid: Opening a modal on page load.
- Avoid: Long forms or multi-step flows inside a modal.

## nav-skip-link · all

**Skip link before the navigation.** Keyboard and screen reader users must move through every navigation link on every page before they reach the content.

Make the first focusable element a link to the main content. Hide it visually until it receives focus, then show it clearly at the top of the page.

- Structure: skip-link → header → nav → main
- Rules: a11y-focus-visible, a11y-contrast-text, content-action-labels
- Avoid: Hiding the skip link with display none, which removes it for keyboard users too.

## pricing-honest-tiers · persuade, operate

**Pricing tiers people can compare honestly.** Pricing pages often hide limits, invent urgency or make the expensive plan look like the only sensible choice. People notice, lose trust and leave to compare elsewhere.

Show two to four plans side by side with the same rows in the same order. Name the limits plainly, show the price with its billing period, and mark at most one plan as recommended with the reason why.

- Structure: plan-columns → price-with-period → limits-list → plan-action → comparison-table → faq
- Rules: content-no-invented-facts, layout-one-primary-action, color-not-only-signal, content-action-labels
- Avoid: Fake countdown timers or "only 3 left" messages.
- Avoid: Prices without the billing period or currency.
