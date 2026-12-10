<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Gradient text only with a stated reason

`fx-no-gradient-text-default` · **reflex (overrule only with a written reason)** · area: Effects · modes: all · check: static `gradient-text`

Text filled with a gradient changes contrast along its length, so part of it is often too faint, and contrast checkers can't measure it. It has also become a stock look that makes a page feel generated rather than designed.

## Do

- Use a solid text colour with measured contrast.
- If gradient text really serves the brand, keep it to a large display word and record why with a waiver.

## Don't

- Fill headings or body text with a gradient by default.

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive fx-no-gradient-text-default: <why this page needs an exception> */
```

Since 0.1.0.
