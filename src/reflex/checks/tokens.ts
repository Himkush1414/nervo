import { validateDtcg } from "../tokens.js";
import type { Check, CheckContext, RawFinding } from "../types.js";

/** Finds the line of a dotted token path in the JSON text, segment by segment. */
function locate(ctx: CheckContext, path: string, key: string): { line: number; col: number } {
  const { text, index } = ctx.file;
  let from = 0;
  const segments = path ? path.split(".") : [];
  // A key that itself contains dots (an error we report) is one segment.
  const parts = key.includes(".")
    ? [...segments.slice(0, segments.length - key.split(".").length), key]
    : segments;
  for (const seg of parts) {
    const at = text.indexOf(`"${seg}"`, from);
    if (at === -1) break;
    from = at;
  }
  return index.at(from);
}

const dtcgValid: Check = {
  impl: "dtcg-valid",
  langs: ["tokens"],
  run(ctx) {
    let json: unknown;
    try {
      json = JSON.parse(ctx.file.text);
    } catch (e) {
      const m = /position (\d+)/.exec(String(e));
      const pos = ctx.file.index.at(m ? Number(m[1]) : 0);
      return [
        {
          ...pos,
          message: `The tokens file isn't valid JSON: ${e instanceof Error ? e.message : String(e)}`,
        },
      ];
    }
    return validateDtcg(json).map(
      (issue): RawFinding => ({
        ...locate(ctx, issue.path, issue.key),
        message: issue.message,
        ...(issue.fixHint ? { fixHint: issue.fixHint } : {}),
      }),
    );
  },
};

export const tokenChecks: Check[] = [dtcgValid];
