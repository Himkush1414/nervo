<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Spacing comes from the spacing scale

`tokens-space-scale` · **reflex (overrule only with a written reason)** · area: Design tokens · modes: all · check: static `space-scale`

Consistent steps between elements create rhythm and make a layout feel deliberate. Odd values like 13px or 27px are a sign of nudging by eye, and they add up to a page that looks slightly off everywhere.

## Do

- Use the spacing tokens, or values from the project's spacing scale, for margin, padding and gap.
- Add a step to the scale if a new distance is needed in many places.

## Don't

- Fine-tune spacing with one-off pixel values.

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive tokens-space-scale: <why this page needs an exception> */
```

Since 0.1.0.
