---
"nervo": patch
---

nervo lint: a waiver comment above a CSS rule now covers the whole rule even when the file has a child combinator (`>`) earlier on. Before, it silently covered only the comment's own line.
