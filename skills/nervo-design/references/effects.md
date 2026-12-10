<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Effects rules

## fx-no-decorative-glow · reflex

**No coloured glow as decoration.** Shadows tell the eye where light comes from and what sits above what. A coloured halo with no offset implies no light source, adds blur that lowers contrast at the edges, and has become a default look of auto-generated pages.

- Do: Use offset shadows in neutral colours to show depth.
- Do: Use a coloured ring only for a real state such as focus.
- Don't: Add zero-offset coloured glows around cards, buttons or text for decoration.

## fx-no-gradient-text-default · reflex

**Gradient text only with a stated reason.** Text filled with a gradient changes contrast along its length, so part of it is often too faint, and contrast checkers can't measure it. It has also become a stock look that makes a page feel generated rather than designed.

- Do: Use a solid text colour with measured contrast.
- Do: If gradient text really serves the brand, keep it to a large display word and record why with a waiver.
- Don't: Fill headings or body text with a gradient by default.
