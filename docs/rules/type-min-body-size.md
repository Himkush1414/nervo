<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Body text is at least 16 pixels and can scale

`type-min-body-size` · **reflex (overrule only with a written reason)** · area: Typography · modes: all · check: static `min-body-size`

Small body text tires the eyes and is hard to read on phones. Setting the root font size in pixels also stops text from following the reader's browser font setting, which many people with low vision rely on.

## Do

- Set body text to 1rem or more, which is 16px by default.
- Size text in rem so it follows the user's font setting.

## Don't

- Set the html font-size in px.
- Use 12px or 14px for paragraphs to fit more in.

## Sources

- [WCAG 2.2 Understanding SC 1.4.4: Resize Text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html) (checked 2026-12-10)

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive type-min-body-size: <why this page needs an exception> */
```

Since 0.1.0.
