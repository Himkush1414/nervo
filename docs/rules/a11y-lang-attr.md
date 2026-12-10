<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->

# The page declares its language

`a11y-lang-attr` · **floor (never break)** · area: Accessibility · modes: all · check: static `html-lang`

Screen readers choose a voice and pronunciation from the page language. Without it, an English page may be read with French rules, and translation and hyphenation also guess wrong.

## Do

- Set the lang attribute on the html element, for example lang="en".
- Mark passages in another language with their own lang attribute.

## Don't

- Leave the html element without lang.
- Set a language that doesn't match the content.

## Sources

- [WCAG 2.2 Understanding SC 3.1.1: Language of Page](https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html) (checked 2026-12-10)

This is a floor rule. It can't be waived or turned off.

Since 0.1.0.
