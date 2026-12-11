// Types for lib.mjs (plain ESM so the build script runs without a compile step).
export interface Concept {
  id: string;
  name: string;
  elements: Set<string>;
}
export interface Rule {
  layer: string;
  concepts: string[];
  exclude?: string[];
}
export function parseElementParts(text: string): Map<string, Concept>;
export function nameElements(
  ...tables: Map<string, Concept>[]
): Map<string, { id: string; name: string; size: number; rank: number }>;
export function classifyElements(
  rules: Rule[],
  lookup: (id: string) => Iterable<string> | undefined,
): Map<string, string>;
export function parseObj(text: string): { positions: Float32Array; indices: Uint32Array };
export function toGltfSpace(positions: Float32Array, offset?: number[]): Float32Array;
export function bounds(positions: ArrayLike<number>): { min: number[]; max: number[] };
export function nodeName(concept: { id: string; name: string }): string;
export function vertexNormals(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
): Float32Array;
