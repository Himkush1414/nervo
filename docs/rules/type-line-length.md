<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Body text lines stay a comfortable length

`type-line-length` · **reflex (overrule only with a written reason)** · area: Typography · modes: read, persuade · check: static `line-length`

Very long lines make the eye lose its place when it jumps back to the start of the next line. Very short lines break the rhythm of reading. About 45 to 80 characters per line is comfortable for most readers.

## Do

- Limit the width of running text, for example max-width between 60ch and 75ch.
- In Tailwind, use max-w-prose or a similar limit on article text.

## Don't

- Let paragraphs stretch across a wide desktop screen.
- Squeeze body text into very narrow columns.

## Review checklist

- [ ] Running text on wide screens is held to a readable column.

## Sources

- [WCAG 2.2 Understanding SC 1.4.8: Visual Presentation](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html) (checked 2026-12-10)

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive type-line-length: <why this page needs an exception> */
```

Since 0.1.0.
