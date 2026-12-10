<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Review checklist

Run `nervo lint` first: it checks the static rules. Then go through these items, which code can't fully check. Floor items must all pass.

## floor

- [ ] Text over images or gradients stays readable at the lightest point behind it. (`a11y-contrast-text`)
- [ ] Each alt text says what the image means here, not just what it looks like. (`a11y-img-alt`)
- [ ] Small controls that are allowed by an exception (inline links in text, spaced targets) are clearly spaced. (`a11y-target-size`)
- [ ] Every status, error or selection that uses colour also uses text, an icon or a shape change. (`color-not-only-signal`)
- [ ] Charts and maps can be read without telling colours apart. (`color-not-only-signal`)
- [ ] Instructions never refer to an element only by its colour. (`color-not-only-signal`)
- [ ] At 320 pixels wide nothing needs horizontal scrolling, except content that needs two dimensions such as maps, data tables or code. (`layout-no-horizontal-scroll`)
- [ ] No section, image or table has a fixed pixel width wider than a phone screen. (`layout-no-horizontal-scroll`)
- [ ] Every number, rating, quote, logo and award on the page comes from PRODUCT.md or a named source. (`content-no-invented-facts`)
- [ ] Missing content is shown as an obvious placeholder, not as plausible fake text. (`content-no-invented-facts`)

## reflex

- [ ] Running text on wide screens is held to a readable column. (`type-line-length`)
- [ ] Each view has exactly one action that looks primary. (`layout-one-primary-action`)
- [ ] Secondary actions are visibly quieter than the primary one. (`layout-one-primary-action`)
- [ ] Every button and link label still makes sense when read on its own. (`content-action-labels`)
- [ ] Every list, table, chart and search result has a designed empty state with a next step. (`states-empty-error-loading`)
- [ ] Every view that loads data shows a loading state and an error state with a retry. (`states-empty-error-loading`)
- [ ] Disabled controls look disabled and active controls respond when pressed. (`states-interactive-complete`)
