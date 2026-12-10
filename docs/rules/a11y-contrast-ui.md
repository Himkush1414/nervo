<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Controls and their borders are visible

`a11y-contrast-ui` · **floor (never break)** · area: Accessibility · modes: all · check: static `contrast-ui`

If the edge of an input or the outline of a button is too faint, people can't find the control at all. Text contrast alone isn't enough when the shape that says "you can type here" disappears.

## Do

- Give the border, fill or icon that identifies a control a 3:1 contrast against the colours next to it.
- Make focus and selected states at least as visible as the resting state.

## Don't

- Use a pale grey hairline as the only sign that a field exists.
- Rely on a subtle background tint to mark a control.

## Sources

- [WCAG 2.2 Understanding SC 1.4.11: Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) (checked 2026-12-10)

This is a floor rule. It can't be waived or turned off.

Since 0.1.0.
