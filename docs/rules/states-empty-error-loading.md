<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Data views design their empty, error and loading states

`states-empty-error-loading` · **reflex (overrule only with a written reason)** · area: States · modes: operate · check: judge (checked by review, no code)

Real data is often missing, slow or broken, and new users always start with nothing. A screen designed only for the happy case shows a blank area, a frozen spinner or a raw error message exactly when people need help.

## Do

- Design an empty state that explains what will appear and offers the next step.
- Show progress while loading, and keep the layout stable when data arrives.
- Write error messages that say what happened and what to do, with a way to retry.

## Don't

- Leave a blank panel when a list has no items.
- Show raw error codes or stack traces to users.

## Review checklist

- [ ] Every list, table, chart and search result has a designed empty state with a next step.
- [ ] Every view that loads data shows a loading state and an error state with a retry.

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive states-empty-error-loading: <why this page needs an exception> */
```

Since 0.1.0.
