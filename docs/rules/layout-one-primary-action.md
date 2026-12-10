<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# One primary action per view

`layout-one-primary-action` · **reflex (overrule only with a written reason)** · area: Layout · modes: persuade · check: judge (checked by review, no code)

When three buttons all shout, none of them is heard. A page that persuades works when the next step is obvious: one action looks primary, and the others look clearly secondary.

## Do

- Give each view or section one visually primary button.
- Style other actions as secondary or as text links.

## Don't

- Put two or more filled, high-contrast buttons side by side with equal weight.

## Review checklist

- [ ] Each view has exactly one action that looks primary.
- [ ] Secondary actions are visibly quieter than the primary one.

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive layout-one-primary-action: <why this page needs an exception> */
```

Since 0.1.0.
