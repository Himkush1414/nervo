import { describe, expect, it } from "vitest";
import { type Action, normalise, parseCommand, targetScore } from "../viewer/src/command.js";

const cases: [string, Action][] = [
  ["hide skin", { do: "layer", layer: "skin", visible: false }],
  ["Hide the skin.", { do: "layer", layer: "skin", visible: false }],
  ["please hide bones", { do: "layer", layer: "skeleton", visible: false }],
  ["show the skeleton", { do: "layer", layer: "skeleton", visible: true }],
  ["turn on organs", { do: "layer", layer: "organs", visible: true }],
  ["switch off blood vessels", { do: "layer", layer: "vessels", visible: false }],
  ["show only nerves", { do: "only", layer: "nerves" }],
  ["only the brain", { do: "only", layer: "brain" }],
  ["just nerves", { do: "only", layer: "nerves" }],
  ["vessels only", { do: "only", layer: "vessels" }],
  ["dim the skin", { do: "layer", layer: "skin", opacity: 0.15, visible: true }],
  ["skin 30%", { do: "layer", layer: "skin", opacity: 0.3, visible: true }],
  ["set bones opacity to 50%", { do: "layer", layer: "skeleton", opacity: 0.5, visible: true }],
  ["x-ray", { do: "look", look: "xray" }],
  ["xray mode", { do: "look", look: "xray" }],
  ["nerve focus", { do: "look", look: "nerves" }],
  ["focus on the nerves", { do: "look", look: "nerves" }],
  ["switch to point cloud", { do: "look", look: "points" }],
  ["figure", { do: "look", look: "figure" }],
  ["show the light body", { do: "look", look: "figure" }],
  ["go to signals", { do: "view", view: "signals" }],
  ["open organs", { do: "view", view: "organs" }],
  ["show the body map", { do: "view", view: "map" }],
  ["focus the sciatic nerve", { do: "focus", query: "sciatic nerve" }],
  ["where is the vagus nerve?", { do: "focus", query: "vagus nerve" }],
  ["show me the left median nerve", { do: "focus", query: "left median nerve" }],
  ["take me to the heart", { do: "focus", query: "heart" }],
  ["open reflex file", { do: "open", query: "reflex" }],
  ["open the linter", { do: "open", query: "linter" }],
  ["replay", { do: "replay", minutes: 30 }],
  ["replay the last 10 minutes", { do: "replay", minutes: 10 }],
  ["replay last 5 min", { do: "replay", minutes: 5 }],
  ["replay last 90 minutes", { do: "replay", minutes: 30 }],
  ["pause", { do: "pause", on: true }],
  ["go live", { do: "pause", on: false }],
  ["high contrast on", { do: "switch", what: "contrast", on: true }],
  ["turn off motion", { do: "switch", what: "motion", on: false }],
  ["labels off", { do: "switch", what: "labels", on: false }],
  ["hide labels", { do: "switch", what: "labels", on: false }],
  ["close the lens", { do: "switch", what: "lens", on: false }],
  ["open lens", { do: "switch", what: "lens", on: true }],
  ["reset view", { do: "reset" }],
  ["zoom in", { do: "zoom", factor: 0.8 }],
  ["shortcuts", { do: "keys" }],
  ["chat", { do: "chat" }],
  ["open chat", { do: "chat" }],
  ["open the chat box", { do: "chat" }],
  ["new chat", { do: "chat" }],
  ["talk", { do: "chat" }],
];

describe("command palette parser", () => {
  it.each(cases)("%s", (text, action) => {
    const parsed = parseCommand(text);
    expect(parsed?.action).toEqual(action);
    expect(parsed?.preview.length).toBeGreaterThan(3);
  });

  it("leaves plain searches alone, so they fall back to search results", () => {
    for (const text of ["sciatic", "median nerve", "lint.finding", "", "   ", "femur"])
      expect(parseCommand(text), text).toBeUndefined();
  });

  it("says what it will do before it does it", () => {
    expect(parseCommand("show only nerves")?.preview).toBe("Show only the Nerves layer");
    expect(parseCommand("replay last 1 minute")?.preview).toBe(
      "Replay the real signals of the last 1 minute",
    );
  });

  it("normalises politeness and punctuation", () => {
    expect(normalise("  Hey Nervo, could you please HIDE the skin?! ")).toBe("hide the skin");
  });

  it("matches a target only when every word is in the label, preferring exact and short", () => {
    expect(targetScore("sciatic nerve", "Sciatic nerve (left)")).toBeDefined();
    expect(targetScore("left median nerve", "Median nerve (left)")).toBeDefined();
    expect(targetScore("median nerve", "Ulnar nerve (left)")).toBeUndefined();
    expect(targetScore("the", "anything")).toBeUndefined();
    const a = targetScore("heart", "heart") as number;
    const b = targetScore("heart", "wall of heart") as number;
    expect(a).toBeLessThan(b);
  });
});
