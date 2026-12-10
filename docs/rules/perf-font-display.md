<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Web fonts don't hide text while loading

`perf-font-display` · **polish (advisory)** · area: Performance · modes: all · check: static `font-display`

By default some browsers hide text for up to a few seconds while a web font downloads. On a slow connection that is a blank page. font-display tells the browser to show text in a fallback font meanwhile.

## Do

- Add font-display swap, or optional for non-essential fonts, to every @font-face rule.

## Don't

- Declare @font-face without font-display.

## Sources

- [MDN: font-display](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@font-face/font-display) (checked 2026-12-10)

Since 0.1.0.
