<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Click and tap targets are at least 24 by 24 pixels

`a11y-target-size` · **floor (never break)** · area: Accessibility · modes: all · check: static `target-size`

Small targets are hard to hit for people with tremors, people using a phone with one hand, and anyone in a moving vehicle. Tiny icon buttons are the usual offender.

## Do

- Make buttons, icon buttons and other controls at least 24 by 24 CSS pixels.
- Prefer 44 by 44 pixels for primary touch controls.
- When a control must look small, enlarge its hit area with padding.

## Don't

- Set an icon button to 16 or 20 pixels square with no padding.
- Pack small controls so close together that their hit areas overlap.

## Review checklist

- [ ] Small controls that are allowed by an exception (inline links in text, spaced targets) are clearly spaced.

## Sources

- [WCAG 2.2 Understanding SC 2.5.8: Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) (checked 2026-12-10)

This is a floor rule. It can't be waived or turned off.

Since 0.1.0.
