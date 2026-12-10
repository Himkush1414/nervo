import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tokenInfo, validateDtcg } from "./tokens.js";

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, "..", "..", "catalog", "fixtures", "tokens-dtcg-valid", name),
      "utf8",
    ),
  );

describe("validateDtcg", () => {
  it("accepts the good fixture", () => {
    expect(validateDtcg(fixture("good.tokens.json"))).toEqual([]);
  });

  it("reports each problem in the bad fixture", () => {
    const issues = validateDtcg(fixture("bad.tokens.json"));
    expect(issues.map((i) => i.message)).toEqual([
      'Token or group name "text.muted" contains ".", "{" or "}", which DTCG forbids.',
      "color.brand: colours are objects in DTCG 2025.10, not strings.",
      'space.4: dimension must be {"value": number, "unit": "px" or "rem"}, got "16px".',
      'space.6: dimension must be {"value": number, "unit": "px" or "rem"}, got {"value":24,"unit":"em"}.',
      "alias: reference {color.missing} points to a token that doesn't exist.",
    ]);
  });

  it("requires a type and rejects non-objects", () => {
    expect(validateDtcg({ a: { $value: 1 } })[0]?.message).toContain("no $type");
    expect(validateDtcg([])[0]?.message).toContain("JSON object");
  });
});

describe("tokenInfo", () => {
  it("extracts colours, spacing and font sizes, following references", () => {
    const info = tokenInfo({
      color: {
        $type: "color",
        a: { $value: { colorSpace: "srgb", components: [1, 1, 1] } },
        b: { $value: "{color.a}" },
      },
      space: {
        $type: "dimension",
        s: { $value: { value: 8, unit: "px" } },
        m: { $value: { value: 1, unit: "rem" } },
      },
      "font-size": { $type: "dimension", body: { $value: { value: 1, unit: "rem" } } },
    });
    expect(info).toEqual({ colors: ["#ffffff"], spacePx: [8, 16], fontSizesPx: [16] });
  });
});
