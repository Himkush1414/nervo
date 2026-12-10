<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Buttons and links say what they do

`content-action-labels` · **reflex (overrule only with a written reason)** · area: Content · modes: all · check: static `vague-link-text`

Screen reader users often list all links on a page, out of context. Ten links called "click here" or "read more" tell them nothing. Clear labels also help everyone who scans instead of reading.

## Do

- Name the action or destination, like "Download the 2026 report" or "Compare plans".
- Make repeated links unique, for example "Read more about pricing".

## Don't

- Use "click here", "here", "read more" or "learn more" as the whole label.

## Review checklist

- [ ] Every button and link label still makes sense when read on its own.

## Sources

- [WCAG 2.2 Understanding SC 2.4.4: Link Purpose (In Context)](https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html) (checked 2026-12-10)

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive content-action-labels: <why this page needs an exception> */
```

Since 0.1.0.
