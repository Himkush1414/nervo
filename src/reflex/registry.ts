import { cssChecks } from "./checks/css.js";
import { markupChecks } from "./checks/markup.js";
import { tokenChecks } from "./checks/tokens.js";
import type { Check } from "./types.js";

/** Every check implementation, by impl name. */
export const checks: ReadonlyMap<string, Check> = new Map(
  [...markupChecks, ...cssChecks, ...tokenChecks].map((c) => [c.impl, c]),
);
