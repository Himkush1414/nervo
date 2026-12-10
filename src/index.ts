/**
 * Public entry point of nervo-wns. Keep this file a thin list of re-exports.
 */
import { packageInfo } from "./core/pkg.js";

export const VERSION: string = packageInfo().version;

export { EventBus, filter, rateLimit } from "./core/bus.js";
export { isNervoError, NervoError } from "./core/errors.js";
export { EventLogTail, EventLogWriter, eventLogPath, readEventLog } from "./core/eventlog.js";
export { computeHealth, HealthMonitor } from "./core/health.js";
export { coreNerves, NerveRegistry } from "./core/nerves.js";
export { createSignal, type Signal } from "./core/signal.js";
export { type CompiledCatalog, compileCatalog, loadCatalog } from "./memory/catalog.js";
export { getPattern, getRule, searchPatterns, searchRules } from "./memory/query.js";
export { shippedCatalog } from "./memory/runtime.js";
export type { Mode, NervoConfig, Pattern, Rule, Severity } from "./memory/schema.js";
