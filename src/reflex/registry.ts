import { markupChecks } from "./checks/markup.js";
import type { Check } from "./types.js";

/** Every check implementation, by impl name. */
export const checks: ReadonlyMap<string, Check> = new Map(
  [...markupChecks].map((c) => [c.impl, c]),
);
