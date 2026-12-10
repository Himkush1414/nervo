<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Colour rules

## color-not-only-signal · floor

**Colour is never the only signal.** Many people have some form of colour vision deficiency, and everyone loses colour on a greyscale printout or in bright sun. If red alone means "error" or green alone means "selected", many people miss it.

- Do: Pair colour with text, an icon, a pattern or a change in shape.
- Do: Mark required fields, errors and states with words, not only a coloured border.
- Do: Give chart series labels or patterns as well as colours.
- Don't: Show form errors only by turning the border red.
- Don't: Tell people to "click the green button".
- Check: Every status, error or selection that uses colour also uses text, an icon or a shape change.
- Check: Charts and maps can be read without telling colours apart.
- Check: Instructions never refer to an element only by its colour.

## color-tokens-not-hex · reflex

**Components use colour tokens, not raw values.** When a project has design tokens, they are the single place where colour is decided. A raw hex value in a component slips past theme changes and dark mode, and a palette slowly turns into dozens of near-duplicates.

- Do: Use the project's colour tokens or CSS custom properties in components.
- Do: Add a new token when a new colour is really needed, then use it.
- Don't: Type hex, rgb or hsl values into component styles when tokens exist.
