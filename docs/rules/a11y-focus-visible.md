<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Keyboard focus is always visible

`a11y-focus-visible` · **floor (never break)** · area: Accessibility · modes: all · check: static `focus-visible`

Keyboard and switch users move through a page by focus. If the focus ring is removed, they lose their place and can't tell what Enter will do. Removing the default outline for looks is one of the most common accessibility bugs.

## Do

- Keep the browser focus outline, or replace it with a clearly visible style under :focus-visible.
- Make the focus style contrast with both the control and the page behind it.

## Don't

- Write outline none on focus without a visible replacement.
- Use the Tailwind outline-none utility without a focus-visible ring or outline.

## Sources

- [WCAG 2.2 Understanding SC 2.4.7: Focus Visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) (checked 2026-12-10)
- [WCAG 2.2 Understanding SC 2.4.11: Focus Not Obscured (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) (checked 2026-12-10)
- [MDN: :focus-visible](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Selectors/:focus-visible) (checked 2026-12-10)

This is a floor rule. It can't be waived or turned off.

Since 0.1.0.
