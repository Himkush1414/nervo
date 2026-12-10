import { existsSync } from "node:fs";
import { join } from "node:path";
import { EventBus } from "./bus.js";
import { EventLogWriter, eventLogPath } from "./eventlog.js";
import { NerveRegistry } from "./nerves.js";
/**
 * A bus whose signals go to the project's event log, so the nerve map can
 * show them. Signals are only written when the project already has a
 * `.nervo/` folder (created by `nervo init`): Nervo never adds files to a
 * project on its own. Without it, the bus still works in memory.
 */
export function projectBus(root, selfId = "core.cli") {
    const registry = new NerveRegistry();
    if (!existsSync(join(root, ".nervo")))
        return new EventBus({ registry, selfId });
    const writer = new EventLogWriter(eventLogPath(root));
    return new EventBus({ registry, selfId, sink: (s) => writer.append(s) });
}
//# sourceMappingURL=project-bus.js.map