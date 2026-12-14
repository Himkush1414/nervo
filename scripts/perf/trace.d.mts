// Types for trace.mjs, so tests can import it.
export interface Scenario {
  seconds: number;
  frames: number;
  layouts: number;
  layoutMs: number;
  styleRecalcs: number;
  styleMs: number;
  paints: number;
  paintMs: number;
  scriptMs: number;
  scriptMsPerFrame: number;
  longTasks: number;
  longestTaskMs: number;
}
export interface Report {
  url: string;
  size: string;
  renderer: string;
  results: Record<string, Scenario>;
}
export const BUDGETS: Record<string, Partial<Record<keyof Scenario, number>>>;
export function overBudget(results: Record<string, Scenario>): string[];
export function findChrome(given?: string): string | undefined;
export function summarise(events: unknown[], ms: number): Scenario;
export function measure(opts: {
  url: string;
  size?: string;
  chrome?: string;
  log?: (name: string, s: Scenario) => void;
  raw?: string;
  why?: boolean;
}): Promise<Report>;
