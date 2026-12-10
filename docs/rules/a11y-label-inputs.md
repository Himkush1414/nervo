<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Form fields have real labels

`a11y-label-inputs` · **floor (never break)** · area: Accessibility · modes: all · check: static `label-inputs`

A label tells screen reader users what a field is for, and makes the label clickable for everyone. Placeholder text disappears as soon as someone types, is often too faint, and isn't announced reliably.

## Do

- Connect every input, select and textarea to a label element, or give it aria-label or aria-labelledby.
- Keep the label visible while the person types.

## Don't

- Use placeholder text as the only label.
- Put a text next to a field without linking it to the field.

## Sources

- [WCAG 2.2 Understanding SC 3.3.2: Labels or Instructions](https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html) (checked 2026-12-10)
- [WCAG 2.2 Understanding SC 1.3.1: Info and Relationships](https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html) (checked 2026-12-10)

This is a floor rule. It can't be waived or turned off.

Since 0.1.0.
