<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Animation respects the reduced-motion setting

`motion-reduced-motion` · **floor (never break)** · area: Motion · modes: all · check: static `reduced-motion`

For people with vestibular disorders, parallax, sliding panels and zooming can cause dizziness and nausea that lasts for hours. Operating systems offer a "reduce motion" switch, and the page should listen to it. Nervo treats this as a floor on purpose, even though WCAG lists it at level AAA.

## Do

- Add a prefers-reduced-motion reduce media query that turns off or shortens non-essential animation and transitions.
- Replace movement with a simple fade or an instant change when motion is reduced.
- In Tailwind, pair animate utilities with a motion-reduce variant.

## Don't

- Ship scroll-triggered or looping animation with no reduced-motion fallback.
- Treat smooth scrolling as essential.

## Sources

- [WCAG 2.2 Understanding SC 2.3.3: Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) (checked 2026-12-10)
- [MDN: prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion) (checked 2026-12-10)

This is a floor rule. It can't be waived or turned off.

Since 0.1.0.
