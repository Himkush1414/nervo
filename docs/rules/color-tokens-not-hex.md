<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Components use colour tokens, not raw values

`color-tokens-not-hex` · **reflex (overrule only with a written reason)** · area: Colour · modes: all · check: static `hardcoded-color`

When a project has design tokens, they are the single place where colour is decided. A raw hex value in a component slips past theme changes and dark mode, and a palette slowly turns into dozens of near-duplicates.

## Do

- Use the project's colour tokens or CSS custom properties in components.
- Add a new token when a new colour is really needed, then use it.

## Don't

- Type hex, rgb or hsl values into component styles when tokens exist.

## Sources

- [Design Tokens Format Module 2025.10](https://www.designtokens.org/tr/2025.10/format/) (checked 2026-12-10)

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive color-tokens-not-hex: <why this page needs an exception> */
```

Since 0.1.0.
