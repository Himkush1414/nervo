<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Images reserve their space before they load

`perf-img-dimensions` · **reflex (overrule only with a written reason)** · area: Performance · modes: all · check: static `img-dimensions`

An image without known dimensions takes no space until it loads, then pushes everything below it down. People lose their place or tap the wrong thing. This layout shift is measured by Core Web Vitals.

## Do

- Give img elements width and height attributes that match the image's aspect ratio.
- Or set aspect-ratio in CSS on the image or its container.

## Don't

- Leave images without dimensions in content that loads above other elements.

## Sources

- [web.dev: Cumulative Layout Shift (CLS)](https://web.dev/articles/cls) (checked 2026-12-10)
- [MDN: <img> element](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img) (checked 2026-12-10)

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive perf-img-dimensions: <why this page needs an exception> */
```

Since 0.1.0.
