// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ORGANS } from "../src/ui/bodymap.js";
import {
  coreLinks,
  createBrainCore,
  NODES,
  nodeFor,
  REGIONS,
  setNodeStatus,
} from "../viewer/src/core.js";

describe("Brain Core catalogue", () => {
  it("gives every real Nervo organ exactly one built node", () => {
    for (const o of ORGANS) {
      const owners = NODES.filter((n) => n.organs.includes(o.id));
      expect(owners, o.id).toHaveLength(1);
      // Built parts: connected, or offline when the hub hasn't turned them on (limbs need .nervo/).
      expect(["connected", "offline"], o.id).toContain(owners[0]?.status);
      expect(nodeFor(o.id)).toBe(owners[0]?.id);
    }
  });

  it("gives each chat brain its own node: echo simulated, the local model offline until the hub says ready", () => {
    expect(NODES.find((n) => n.id === "echo-brain")).toMatchObject({
      status: "simulated",
      organs: ["brain.echo"],
    });
    expect(NODES.find((n) => n.id === "local-llm")).toMatchObject({
      status: "offline",
      organs: ["brain.ollama"],
    });
    expect(nodeFor("brain.ollama")).toBe("local-llm");
  });

  it("keeps planned nodes honest: no organs, a rating, a licence and a cost", () => {
    const planned = NODES.filter((n) => n.status === "planned");
    expect(planned.length).toBeGreaterThanOrEqual(8);
    for (const n of planned) {
      expect(n.organs, n.id).toEqual([]);
      expect(n.rating, n.id).toBeDefined();
      expect(n.licence.length, n.id).toBeGreaterThan(3);
      expect(n.cost, n.id).toMatch(/free/i);
    }
    for (const n of NODES) expect(n.cost, n.id).not.toMatch(/\$|paid plan|subscription required/i);
  });

  it("names every node once, on a known region with its own shape, and links only known nodes", () => {
    const ids = NODES.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    const shapes = Object.values(REGIONS).map((r) => r.shape);
    expect(new Set(shapes).size).toBe(shapes.length);
    for (const [a, b] of coreLinks()) {
      expect(ids).toContain(a);
      expect(ids).toContain(b);
    }
    expect(NODES.find((n) => n.id === "mind")?.what).toMatch(/not a mind/);
  });
});

describe("Brain Core renderer", () => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  const anchors = new Map(
    NODES.map((n, i) => [n.anchor, [i * 0.01, 1.6, 0] as [number, number, number]]),
  );
  const host = () => {
    const el = document.createElement("div");
    document.body.append(el);
    return el;
  };

  it("hands the WebGL renderer centred points, the ember and every link, and routes pulses to it", () => {
    const calls: {
      pulses: number;
      ripples: number;
      links: number;
      core: unknown;
      points: number[][];
    } = {
      pulses: 0,
      ripples: 0,
      links: 0,
      core: undefined,
      points: [],
    };
    const canvas = document.createElement("canvas");
    const core = createBrainCore({
      host: host(),
      points: [
        [0, 1.5, 0],
        [0.2, 1.7, 0.1],
      ],
      anchors,
      reducedMotion: () => true,
      onPick: () => {},
      gl: (o) => {
        calls.links = o.links.length;
        calls.core = o.core;
        calls.points = o.points;
        return {
          canvas,
          project: () => [10, 10, 0],
          render: () => {},
          pulse: () => {
            calls.pulses++;
          },
          ripple: () => {
            calls.ripples++;
          },
          busy: () => false,
          resize: () => {},
          dispose: () => {},
        };
      },
    });
    expect(canvas.className).toBe("");
    expect(calls.links).toBe(coreLinks().length);
    expect(calls.core).toBeDefined();
    // Centred on the middle of the bounding box.
    expect(calls.points[0]?.[1]).toBeCloseTo(-0.1);
    core.pulse("claude-code", "hooks");
    core.pulse("planned-thing", "hooks");
    expect(calls.pulses).toBe(1);
    expect(calls.ripples).toBe(1);
    core.dispose();
  });

  it("falls back to the 2D canvas when WebGL cannot start", () => {
    const el = host();
    const core = createBrainCore({
      host: el,
      points: [],
      anchors,
      reducedMotion: () => true,
      onPick: () => {},
      gl: () => {
        throw new Error("no WebGL");
      },
    });
    expect(el.querySelector("canvas.core-canvas")).not.toBeNull();
    expect(el.querySelectorAll(".core-node").length).toBe(NODES.length);
    core.dispose();
  });

  it("pulses live nodes only, and shows each state as a word on the node", () => {
    let pulses = 0;
    const make = () =>
      createBrainCore({
        host: host(),
        points: [],
        anchors,
        reducedMotion: () => true,
        onPick: () => {},
        gl: () => ({
          canvas: document.createElement("canvas"),
          project: () => [10, 10, 0],
          render: () => {},
          pulse: () => {
            pulses++;
          },
          ripple: () => {},
          busy: () => false,
          resize: () => {},
          dispose: () => {},
        }),
      });
    const offline = make();
    const label = (id: string) =>
      document.querySelector(`.core-node[data-id="${id}"] .core-label`)?.textContent;
    expect(label("local-llm")).toBe("Local LLM · OFFLINE");
    expect(label("echo-brain")).toBe("Echo brain · SIMULATED");
    offline.pulse("local-llm", "event-log");
    expect(pulses).toBe(0);
    offline.pulse("echo-brain", "event-log");
    expect(pulses).toBe(1);
    offline.dispose();

    setNodeStatus("local-llm", "connected", "qwen on this computer");
    try {
      const live = make();
      expect(coreLinks()).toContainEqual(["local-llm", "event-log"]);
      expect(
        document.querySelector('.core-node[data-id="local-llm"]')?.getAttribute("aria-label"),
      ).toContain("connected");
      live.pulse("local-llm", "event-log");
      expect(pulses).toBe(2);
      live.dispose();
    } finally {
      setNodeStatus("local-llm", "offline");
    }
  });
});
