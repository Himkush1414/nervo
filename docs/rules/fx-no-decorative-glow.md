<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# No coloured glow as decoration

`fx-no-decorative-glow` · **reflex (overrule only with a written reason)** · area: Effects · modes: all · check: static `decorative-glow`

Shadows tell the eye where light comes from and what sits above what. A coloured halo with no offset implies no light source, adds blur that lowers contrast at the edges, and has become a default look of auto-generated pages.

## Do

- Use offset shadows in neutral colours to show depth.
- Use a coloured ring only for a real state such as focus.

## Don't

- Add zero-offset coloured glows around cards, buttons or text for decoration.

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive fx-no-decorative-glow: <why this page needs an exception> */
```

Since 0.1.0.
