<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Text has enough contrast with its background

`a11y-contrast-text` · **floor (never break)** · area: Accessibility · modes: all · check: static `contrast-text`

Low-contrast text is hard or impossible to read for people with low vision, older people, anyone on a cheap or dim screen, and anyone outdoors in sunlight. Pale grey on white looks refined in a design tool and fails in real life.

## Do

- Keep normal text at a contrast ratio of 4.5:1 or more against its background.
- Allow 3:1 only for large text, which means at least 24px, or at least 18.66px when bold.
- Check text that sits on images, gradients or tinted panels against the lightest part behind it.

## Don't

- Use light grey body text on a white or off-white background.
- Put coloured text on a coloured background without measuring the pair.

## Review checklist

- [ ] Text over images or gradients stays readable at the lightest point behind it.

## Sources

- [WCAG 2.2 Understanding SC 1.4.3: Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) (checked 2026-12-10)

This is a floor rule. It can't be waived or turned off.

Since 0.1.0.
