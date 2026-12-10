<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Layout rules

## layout-no-horizontal-scroll · floor

**No sideways scrolling on a 320 pixel wide screen.** People who zoom to 400 percent, and people on small phones, see the page at about 320 CSS pixels wide. If content then needs sideways scrolling, every line has to be read by scrolling back and forth, which is close to unusable.

- Do: Let layouts reflow into one column at narrow widths.
- Do: Give images, videos, tables and code blocks max-width 100 percent or their own scroll container.
- Do: Let long words and URLs wrap.
- Don't: Set fixed widths in pixels on page sections.
- Don't: Let one wide element push the whole page sideways.
- Check: At 320 pixels wide nothing needs horizontal scrolling, except content that needs two dimensions such as maps, data tables or code.
- Check: No section, image or table has a fixed pixel width wider than a phone screen.

## layout-no-nested-cards · reflex

**No cards inside cards.** A card says "this is one separate thing". Boxes inside boxes add borders, shadows and padding without adding meaning, waste space on small screens, and make it hard to see what belongs together.

- Do: Use spacing, a divider or a heading to group content inside a card.
- Do: Flatten the structure when a card holds a list of items.
- Don't: Put bordered or shadowed card containers inside other cards.

## layout-one-primary-action · reflex · persuade

**One primary action per view.** When three buttons all shout, none of them is heard. A page that persuades works when the next step is obvious: one action looks primary, and the others look clearly secondary.

- Do: Give each view or section one visually primary button.
- Do: Style other actions as secondary or as text links.
- Don't: Put two or more filled, high-contrast buttons side by side with equal weight.
- Check: Each view has exactly one action that looks primary.
- Check: Secondary actions are visibly quieter than the primary one.
