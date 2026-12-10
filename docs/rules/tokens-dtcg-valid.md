<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# The tokens file follows the DTCG format

`tokens-dtcg-valid` · **floor (never break)** · area: Design tokens · modes: all · check: static `dtcg-valid`

design.tokens.json is the source every tool reads: Nervo's checks, code generators and design apps. If it doesn't follow the standard format, tools silently misread colours and sizes and the whole system drifts.

## Do

- Give every token a $value and a known $type, directly or from its group.
- Write colours as objects with colorSpace and components, and dimensions as objects with value and a px or rem unit.
- Point references at tokens that exist, using the {group.token} form.

## Don't

- Write colours as bare hex strings in the 2025.10 format.
- Use names that start with $ or contain dots or curly braces.

## Sources

- [Design Tokens Format Module 2025.10](https://www.designtokens.org/tr/2025.10/format/) (checked 2026-12-10)
- [Design Tokens Color Module 2025.10](https://www.designtokens.org/tr/2025.10/color/) (checked 2026-12-10)

This is a floor rule. It can't be waived or turned off.

Since 0.1.0.
