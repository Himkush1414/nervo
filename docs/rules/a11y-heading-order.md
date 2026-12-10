<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Headings form an outline without gaps

`a11y-heading-order` · **reflex (overrule only with a written reason)** · area: Accessibility · modes: all · check: static `heading-order`

Screen reader users jump between headings to scan a page, the way sighted people skim. One clear h1 and levels that don't skip make that outline make sense. Picking a heading level for its font size breaks it.

## Do

- Use one h1 for the page's main topic.
- Go down one level at a time, h2 then h3, and style sizes with CSS.

## Don't

- Jump from h1 to h4 because h4 has the right size.
- Put several h1 elements on one page.

## Sources

- [WCAG 2.2 Understanding SC 1.3.1: Info and Relationships](https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html) (checked 2026-12-10)

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive a11y-heading-order: <why this page needs an exception> */
```

Since 0.1.0.
