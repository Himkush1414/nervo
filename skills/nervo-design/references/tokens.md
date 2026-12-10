<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Design tokens rules

## tokens-dtcg-valid · floor

**The tokens file follows the DTCG format.** design.tokens.json is the source every tool reads: Nervo's checks, code generators and design apps. If it doesn't follow the standard format, tools silently misread colours and sizes and the whole system drifts.

- Do: Give every token a $value and a known $type, directly or from its group.
- Do: Write colours as objects with colorSpace and components, and dimensions as objects with value and a px or rem unit.
- Do: Point references at tokens that exist, using the {group.token} form.
- Don't: Write colours as bare hex strings in the 2025.10 format.
- Don't: Use names that start with $ or contain dots or curly braces.

## tokens-space-scale · reflex

**Spacing comes from the spacing scale.** Consistent steps between elements create rhythm and make a layout feel deliberate. Odd values like 13px or 27px are a sign of nudging by eye, and they add up to a page that looks slightly off everywhere.

- Do: Use the spacing tokens, or values from the project's spacing scale, for margin, padding and gap.
- Do: Add a step to the scale if a new distance is needed in many places.
- Don't: Fine-tune spacing with one-off pixel values.
