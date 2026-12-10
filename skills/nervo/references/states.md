<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# States rules

## states-empty-error-loading · reflex · operate

**Data views design their empty, error and loading states.** Real data is often missing, slow or broken, and new users always start with nothing. A screen designed only for the happy case shows a blank area, a frozen spinner or a raw error message exactly when people need help.

- Do: Design an empty state that explains what will appear and offers the next step.
- Do: Show progress while loading, and keep the layout stable when data arrives.
- Do: Write error messages that say what happened and what to do, with a way to retry.
- Don't: Leave a blank panel when a list has no items.
- Don't: Show raw error codes or stack traces to users.
- Check: Every list, table, chart and search result has a designed empty state with a next step.
- Check: Every view that loads data shows a loading state and an error state with a retry.

## states-interactive-complete · reflex

**Interactive elements style every state.** People need feedback: this can be clicked, this has focus, this is being pressed, this is unavailable. A control styled only for hover gives nothing to keyboard users and nothing on touch screens, where hover doesn't exist.

- Do: When you style hover, also style focus-visible.
- Do: Style active and disabled states for buttons and links.
- Don't: Add a hover effect and forget keyboard focus.
- Check: Disabled controls look disabled and active controls respond when pressed.
