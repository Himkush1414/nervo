# Design

How this product should look and feel. Claude Code reads this before building UI
(through the nervo-design skill). Keep it short and specific; replace every
`>` prompt with your answer.

## Mode

{{mode}}. Change `mode` in `nervo.config.json` if this is wrong.
(`persuade` = marketing pages, `operate` = apps and dashboards, `read` = docs and
articles, `experience` = portfolios and showcases.)

## Personality

> Three words for how it should feel, and three it must never feel like.

## Colour

Tokens live in `design.tokens.json` (`color.*`). The starter palette passes WCAG
contrast for every text and control pair listed in its descriptions.

> Brand colour, if any, and where it may appear.

## Type

- Families: `font-family.sans` for UI and body, `font-family.mono` for code.
- Sizes: only the `font-size.*` scale. Body text is 16px or more.
- Line length: 45 to 75 characters for reading text.

## Space and layout

- Spacing: only the `space.*` scale (4px steps at the small end).
- One primary action per screen. Content first, decoration second.
- Works from 320px wide with no sideways scrolling.

## Motion

- Durations from `duration.*` (120 to 320ms). Motion explains a change; it never decorates.
- Every animation has a `prefers-reduced-motion: reduce` fallback.

## Components

> List the components this project already has (buttons, inputs, cards...).
> Claude should reuse these before making new ones.

## Don'ts

> Anything specific to avoid: styles you dislike, competitors' looks, banned words.
