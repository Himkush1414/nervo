// The command palette's plain-language parser: "hide skin", "show only nerves",
// "focus the sciatic nerve", "replay the last 10 minutes". Deterministic and local:
// no model is needed. Unknown phrases fall back to search in the palette.

export type LayerName = "skeleton" | "nerves" | "vessels" | "brain" | "organs" | "skin";
export type LookName = "figure" | "xray" | "nerves" | "points";
export type ViewName = "map" | "organs" | "signals";
export type Switch = "labels" | "motion" | "contrast" | "lens";

export type Action =
  | { do: "layer"; layer: LayerName; visible?: boolean; opacity?: number }
  | { do: "only"; layer: LayerName }
  | { do: "look"; look: LookName }
  | { do: "view"; view: ViewName }
  | { do: "focus"; query: string }
  | { do: "open"; query: string }
  | { do: "replay"; minutes: number }
  | { do: "pause"; on: boolean }
  | { do: "switch"; what: Switch; on: boolean }
  | { do: "reset" }
  | { do: "zoom"; factor: number }
  | { do: "keys" }
  | { do: "chat" };

export interface Parsed {
  action: Action;
  /** What will happen, in words, shown before Enter. */
  preview: string;
}

const LAYERS: [RegExp, LayerName, string][] = [
  [/^(skin|the skin|body surface)$/, "skin", "Skin"],
  [/^(bones?|skeleton|the skeleton)$/, "skeleton", "Skeleton"],
  [/^(nerves?|nervous system|the nervous system)$/, "nerves", "Nerves"],
  [/^(vessels?|blood vessels?|arteries|veins|blood)$/, "vessels", "Vessels"],
  [/^(brain|the brain)$/, "brain", "Brain"],
  [/^(organs?|viscera|inner organs)$/, "organs", "Organs"],
];

const LOOKS: [RegExp, LookName, string][] = [
  [/^(figure|filaments?|light body)( (mode|look|view))?$/, "figure", "Figure"],
  [/^(x ?-?ray)( (mode|look|view))?$/, "xray", "X-ray"],
  [/^(nerve focus|focus (on )?(the )?nerves|nerves? (mode|look|view))$/, "nerves", "Nerve focus"],
  [/^(point cloud|points|dots)( (mode|look|view))?$/, "points", "Point cloud"],
];

const VIEWS: [RegExp, ViewName, string][] = [
  [/^(the )?(organs?|organs? list|organ table)$/, "organs", "the Organs list"],
  [/^(the )?(signals?|signal feed|feed|events?|all signals)$/, "signals", "the Signals feed"],
  [/^(the )?(body|body map|map|3d( view)?|anatomy)$/, "map", "the Body map"],
];

const SWITCHES: [RegExp, Switch, string][] = [
  [/^(high )?contrast( mode)?$/, "contrast", "High contrast"],
  [/^labels?$/, "labels", "Labels"],
  [/^(motion|animations?|movement)$/, "motion", "Motion"],
  [/^(the )?(nervo )?lens$/, "lens", "the Lens"],
];

function match<T>(table: [RegExp, T, string][], s: string): [T, string] | undefined {
  for (const [re, value, name] of table) if (re.test(s)) return [value, name];
  return undefined;
}

/** Lower case, no punctuation or politeness, single spaces. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9%\- ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(hey )?(nervo )?(please )?(can you |could you )?(please )?/, "")
    .replace(/ please$/, "")
    .trim();
}

export function parseCommand(text: string): Parsed | undefined {
  const s = normalise(text);
  if (!s) return undefined;

  if (/^((open|start|new)( a| the)? )?chat( box)?$|^(talk|ask nervo)$/.test(s))
    return { action: { do: "chat" }, preview: "Open the chat" };
  if (/^(keys|shortcuts|keyboard shortcuts|help|\?)$/.test(s))
    return { action: { do: "keys" }, preview: "Open the keyboard shortcuts" };
  if (/^(reset|reset( the)? (view|camera)|home|recentre|recenter|center|centre)$/.test(s))
    return { action: { do: "reset" }, preview: "Reset the 3D view" };
  if (/^zoom in$/.test(s)) return { action: { do: "zoom", factor: 0.8 }, preview: "Zoom in" };
  if (/^zoom out$/.test(s)) return { action: { do: "zoom", factor: 1.25 }, preview: "Zoom out" };
  if (/^(pause|freeze|stop( live)?( signals)?)$/.test(s))
    return { action: { do: "pause", on: true }, preview: "Pause live signals" };
  if (/^(resume|play|unpause|go live|continue)$/.test(s))
    return { action: { do: "pause", on: false }, preview: "Resume live signals" };

  const replay = s.match(
    /^(replay|play back|rewind)( the)?( last)?( (\d+) ?(m|min|mins|minutes?))?$/,
  );
  if (replay) {
    const minutes = Math.min(30, Math.max(1, Number(replay[5] ?? 30)));
    return {
      action: { do: "replay", minutes },
      preview: `Replay the real signals of the last ${minutes} minute${minutes === 1 ? "" : "s"}`,
    };
  }

  // Looks before layers and focus ("nerve focus", "focus on nerves").
  const look = match(LOOKS, s.replace(/^(switch to|use|go to|show) (the )?/, ""));
  if (look)
    return { action: { do: "look", look: look[0] }, preview: `Switch to the ${look[1]} look` };

  // Switches: "high contrast on", "turn off labels", "motion off".
  const sw = s.match(/^(turn |switch )?(on |off )?(.+?)( on| off)?$/);
  if (sw) {
    const target = match(SWITCHES, sw[3] ?? "");
    const word = (sw[2] ?? sw[4] ?? "").trim();
    if (target && word)
      return {
        action: { do: "switch", what: target[0], on: word === "on" },
        preview: `Turn ${target[1]} ${word}`,
      };
  }
  const lens = s.match(/^(open|show|close|hide) (the )?(nervo )?lens$/);
  if (lens)
    return {
      action: { do: "switch", what: "lens", on: lens[1] === "open" || lens[1] === "show" },
      preview: `${lens[1] === "open" || lens[1] === "show" ? "Show" : "Hide"} the Lens`,
    };

  // Layers: "show only nerves", "nerves only", "hide skin", "skin 30%", "dim bones".
  const only = s.match(/^(show |display )?(only|just) (the )?(.+)$/) ?? s.match(/^(.+) only$/);
  if (only) {
    const layer = match(LAYERS, (only[4] ?? only[1] ?? "").trim());
    if (layer)
      return {
        action: { do: "only", layer: layer[0] },
        preview: `Show only the ${layer[1]} layer`,
      };
  }
  const vis = s.match(
    /^(hide|remove|turn off|switch off|show|display|turn on|switch on|add) (the )?(.+)$/,
  );
  if (vis) {
    const layer = match(LAYERS, vis[3] ?? "");
    const visible = !/^(hide|remove|turn off|switch off)$/.test(vis[1] ?? "");
    if (layer)
      return {
        action: { do: "layer", layer: layer[0], visible },
        preview: `${visible ? "Show" : "Hide"} the ${layer[1]} layer`,
      };
    const target = match(SWITCHES, vis[3] ?? "");
    if (target && target[0] !== "contrast")
      return {
        action: { do: "switch", what: target[0], on: visible },
        preview: `${visible ? "Show" : "Hide"} ${target[1].replace(/^Labels$/, "the labels")}`,
      };
  }
  const dim = s.match(/^(dim|fade) (the )?(.+)$/);
  if (dim) {
    const layer = match(LAYERS, dim[3] ?? "");
    if (layer)
      return {
        action: { do: "layer", layer: layer[0], opacity: 0.15, visible: true },
        preview: `Dim the ${layer[1]} layer to 15%`,
      };
  }
  const pct =
    s.match(/^(set )?(the )?(.+?) (opacity )?(to )?(\d{1,3}) ?%$/) ??
    s.match(/^(.+?) at (\d{1,3}) ?%$/);
  if (pct) {
    const name = (pct.length === 7 ? pct[3] : pct[1]) ?? "";
    const n = Number(pct.length === 7 ? pct[6] : pct[2]);
    const layer = match(LAYERS, name.trim());
    if (layer && n >= 0 && n <= 100)
      return {
        action: { do: "layer", layer: layer[0], opacity: n / 100, visible: n > 0 },
        preview: `Set the ${layer[1]} layer to ${n}%`,
      };
  }

  // Views: "open organs", "go to signals", "show the body map".
  const view = s.match(/^(go to|open|show|switch to|view) (.+)$/);
  if (view) {
    const v = match(VIEWS, view[2] ?? "");
    if (v) return { action: { do: "view", view: v[0] }, preview: `Go to ${v[1]}` };
  }

  // Targets: "focus the sciatic nerve", "where is the vagus", "open reflex file".
  const focus = s.match(
    /^(focus( on)?|go to|zoom (in )?(to|on)|show me|take me to|find|where is|wheres|locate) (the )?(.+)$/,
  );
  if (focus?.[6])
    return { action: { do: "focus", query: focus[6] }, preview: `Focus on “${focus[6]}”` };
  const open = s.match(/^open (the )?(.+?)( file| organ file)?$/);
  if (open?.[2])
    return { action: { do: "open", query: open[2] }, preview: `Open the file for “${open[2]}”` };

  return undefined;
}

/** Words in a target query that say nothing about which part is meant. */
const STOP = new Set(["the", "a", "an", "of", "my", "file", "organ", "part", "please"]);

/**
 * Score how well a label matches a target query: every word must appear in the label.
 * Lower is better; undefined when some word is missing.
 */
export function targetScore(query: string, label: string): number | undefined {
  const words = normalise(query)
    .split(" ")
    .filter((w) => w && !STOP.has(w));
  if (words.length === 0) return undefined;
  const l = label.toLowerCase();
  for (const w of words) {
    const stem = w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w;
    if (!l.includes(stem)) return undefined;
  }
  const exact = l === normalise(query) ? 0 : l.startsWith(words[0] as string) ? 1 : 2;
  return exact * 1000 + l.length;
}
