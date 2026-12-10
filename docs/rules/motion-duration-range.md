<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Interface transitions take 100 to 500 milliseconds

`motion-duration-range` · **polish (advisory)** · area: Motion · modes: all · check: static `duration-range`

Transitions under about 100 ms are too quick to notice, so they add nothing. Interface transitions over about half a second make the product feel slow, because people wait for the motion to end before they act. Longer motion belongs to deliberate storytelling, not to buttons and menus.

## Do

- Keep hover, open and close transitions between 100 and 500 ms.
- Use the shorter end for small changes and the longer end for large panels.

## Don't

- Animate a menu for a full second.
- Use 50 ms transitions that read as flicker.

Since 0.1.0.
