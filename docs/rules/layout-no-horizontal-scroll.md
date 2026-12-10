<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# No sideways scrolling on a 320 pixel wide screen

`layout-no-horizontal-scroll` · **floor (never break)** · area: Layout · modes: all · check: render `no-horizontal-scroll` (planned; judged by review until then)

People who zoom to 400 percent, and people on small phones, see the page at about 320 CSS pixels wide. If content then needs sideways scrolling, every line has to be read by scrolling back and forth, which is close to unusable.

## Do

- Let layouts reflow into one column at narrow widths.
- Give images, videos, tables and code blocks max-width 100 percent or their own scroll container.
- Let long words and URLs wrap.

## Don't

- Set fixed widths in pixels on page sections.
- Let one wide element push the whole page sideways.

## Review checklist

- [ ] At 320 pixels wide nothing needs horizontal scrolling, except content that needs two dimensions such as maps, data tables or code.
- [ ] No section, image or table has a fixed pixel width wider than a phone screen.

## Sources

- [WCAG 2.2 Understanding SC 1.4.10: Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) (checked 2026-12-10)

This is a floor rule. It can't be waived or turned off.

Since 0.1.0.
