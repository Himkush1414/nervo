<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# No endless decorative animation

`motion-no-infinite-decoration` · **reflex (overrule only with a written reason)** · area: Motion · modes: all · check: static `infinite-animation`

Something that pulses, bounces or scrolls forever pulls the eye away from the content, makes reading hard for people with attention difficulties, and quickly looks cheap. Endless motion should mean something, like a loading spinner while work is in progress.

## Do

- Let decorative animation run once or a few times, then stop.
- Keep endless animation for status that is really ongoing, like a loading indicator.
- Give people a way to pause anything that moves for more than five seconds.

## Don't

- Add pulsing dots, glowing badges or marquees that never stop.
- Use the Tailwind ping, pulse or bounce utilities on static content.

## Sources

- [WCAG 2.2 Understanding SC 2.2.2: Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html) (checked 2026-12-10)

## Overruling

This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:

```css
/* nervo-waive motion-no-infinite-decoration: <why this page needs an exception> */
```

Since 0.1.0.
