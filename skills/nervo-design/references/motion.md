<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Motion rules

## motion-reduced-motion · floor

**Animation respects the reduced-motion setting.** For people with vestibular disorders, parallax, sliding panels and zooming can cause dizziness and nausea that lasts for hours. Operating systems offer a "reduce motion" switch, and the page should listen to it. Nervo treats this as a floor on purpose, even though WCAG lists it at level AAA.

- Do: Add a prefers-reduced-motion reduce media query that turns off or shortens non-essential animation and transitions.
- Do: Replace movement with a simple fade or an instant change when motion is reduced.
- Do: In Tailwind, pair animate utilities with a motion-reduce variant.
- Don't: Ship scroll-triggered or looping animation with no reduced-motion fallback.
- Don't: Treat smooth scrolling as essential.

## motion-no-infinite-decoration · reflex

**No endless decorative animation.** Something that pulses, bounces or scrolls forever pulls the eye away from the content, makes reading hard for people with attention difficulties, and quickly looks cheap. Endless motion should mean something, like a loading spinner while work is in progress.

- Do: Let decorative animation run once or a few times, then stop.
- Do: Keep endless animation for status that is really ongoing, like a loading indicator.
- Do: Give people a way to pause anything that moves for more than five seconds.
- Don't: Add pulsing dots, glowing badges or marquees that never stop.
- Don't: Use the Tailwind ping, pulse or bounce utilities on static content.

## motion-duration-range · polish

**Interface transitions take 100 to 500 milliseconds.** Transitions under about 100 ms are too quick to notice, so they add nothing. Interface transitions over about half a second make the product feel slow, because people wait for the motion to end before they act. Longer motion belongs to deliberate storytelling, not to buttons and menus.

- Do: Keep hover, open and close transitions between 100 and 500 ms.
- Do: Use the shorter end for small changes and the longer end for large panels.
- Don't: Animate a menu for a full second.
- Don't: Use 50 ms transitions that read as flicker.
