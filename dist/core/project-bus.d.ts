import { EventBus } from "./bus.js";
/**
 * A bus whose signals go to the project's event log, so the nerve map can
 * show them. Signals are only written when the project already has a
 * `.nervo/` folder (created by `nervo init`): Nervo never adds files to a
 * project on its own. Without it, the bus still works in memory.
 */
export declare function projectBus(root: string, selfId?: string): EventBus;
