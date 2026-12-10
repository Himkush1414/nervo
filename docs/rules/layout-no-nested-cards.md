<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# No cards inside cards

`layout-no-nested-cards` · **reflex (overrule only with a written reason)** · area: Layout · modes: all · check: static `nested-cards`

A card says "this is one separate thing". Boxes inside boxes add borders, shadows and padding without adding meaning, waste space on small screens, and make it hard to see what belongs together.

## Do

- Use spacing, a divider or a heading to group content inside a card.
- Flatten the structure when a card holds a list of items.

## Don't

- Put bordered or shadowed card containers inside other cards.

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive layout-no-nested-cards: <why this page needs an exception> */
```

Since 0.1.0.
