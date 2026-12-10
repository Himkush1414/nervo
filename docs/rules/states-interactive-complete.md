<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Interactive elements style every state

`states-interactive-complete` · **reflex (overrule only with a written reason)** · area: States · modes: all · check: static `interactive-states`

People need feedback: this can be clicked, this has focus, this is being pressed, this is unavailable. A control styled only for hover gives nothing to keyboard users and nothing on touch screens, where hover doesn't exist.

## Do

- When you style hover, also style focus-visible.
- Style active and disabled states for buttons and links.

## Don't

- Add a hover effect and forget keyboard focus.

## Review checklist

- [ ] Disabled controls look disabled and active controls respond when pressed.

## Sources

- [WCAG 2.2 Understanding SC 2.4.7: Focus Visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) (checked 2026-12-10)

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive states-interactive-complete: <why this page needs an exception> */
```

Since 0.1.0.
