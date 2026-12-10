<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Performance rules

## perf-img-dimensions · reflex

**Images reserve their space before they load.** An image without known dimensions takes no space until it loads, then pushes everything below it down. People lose their place or tap the wrong thing. This layout shift is measured by Core Web Vitals.

- Do: Give img elements width and height attributes that match the image's aspect ratio.
- Do: Or set aspect-ratio in CSS on the image or its container.
- Don't: Leave images without dimensions in content that loads above other elements.

## perf-font-display · polish

**Web fonts don't hide text while loading.** By default some browsers hide text for up to a few seconds while a web font downloads. On a slow connection that is a blank page. font-display tells the browser to show text in a fallback font meanwhile.

- Do: Add font-display swap, or optional for non-essential fonts, to every @font-face rule.
- Don't: Declare @font-face without font-display.
