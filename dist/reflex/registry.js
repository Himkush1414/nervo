import { cssChecks } from "./checks/css.js";
import { markupChecks } from "./checks/markup.js";
import { tokenChecks } from "./checks/tokens.js";
/** Every check implementation, by impl name. */
export const checks = new Map([...markupChecks, ...cssChecks, ...tokenChecks].map((c) => [c.impl, c]));
//# sourceMappingURL=registry.js.map