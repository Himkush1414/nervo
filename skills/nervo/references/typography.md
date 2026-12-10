<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# Typography rules

## type-line-length · reflex · read, persuade

**Body text lines stay a comfortable length.** Very long lines make the eye lose its place when it jumps back to the start of the next line. Very short lines break the rhythm of reading. About 45 to 80 characters per line is comfortable for most readers.

- Do: Limit the width of running text, for example max-width between 60ch and 75ch.
- Do: In Tailwind, use max-w-prose or a similar limit on article text.
- Don't: Let paragraphs stretch across a wide desktop screen.
- Don't: Squeeze body text into very narrow columns.
- Check: Running text on wide screens is held to a readable column.

## type-min-body-size · reflex

**Body text is at least 16 pixels and can scale.** Small body text tires the eyes and is hard to read on phones. Setting the root font size in pixels also stops text from following the reader's browser font setting, which many people with low vision rely on.

- Do: Set body text to 1rem or more, which is 16px by default.
- Do: Size text in rem so it follows the user's font setting.
- Don't: Set the html font-size in px.
- Don't: Use 12px or 14px for paragraphs to fit more in.

## type-max-two-families · polish

**At most two typefaces, plus one for code.** Each extra typeface adds download weight and visual noise. One family for text, and maybe one contrasting family for headings, is enough for almost every product. A monospace face for code doesn't count.

- Do: Choose one text family and at most one display family.
- Do: Get variety from weight and size inside a family.
- Don't: Mix three or more decorative families on one site.

## type-scale-consistent · polish

**Font sizes come from one scale.** A small set of sizes that relate to each other gives a page a clear hierarchy. Many one-off sizes, like 15px here and 17px there, make it look unplanned and make headings and body text harder to tell apart.

- Do: Define a type scale once, as tokens or CSS custom properties, and use only those sizes.
- Do: Keep the number of distinct sizes small, usually six to eight.
- Don't: Pick font sizes by eye for each component.
