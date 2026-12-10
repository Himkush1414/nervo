// Generates the README hero: an original, procedurally drawn nervous system
// (point-cloud brain, spinal cord, branching nerves) with one 5-second wave
// of signals, in a dark and a light version. Deterministic (seeded), so the
// output only changes when this file does.
// Usage: node scripts/make-hero.mjs   → docs/assets/nervo-hero-{dark,light}.svg
import { writeFileSync } from "node:fs";

const W = 1280;
const H = 680;
const CX = 640;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n = (v) => Math.round(v * 10) / 10;

/** Catmull-Rom through the points, as a cubic Bézier path. */
function smooth(pts) {
  let d = `M${n(pts[0][0])} ${n(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(p2[0])} ${n(p2[1])}`;
  }
  return d;
}

/** Points sampled along a polyline every `step` px, with direction. */
function along(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    for (let s = 0; s < len; s += step)
      out.push([x1 + ((x2 - x1) * s) / len, y1 + ((y2 - y1) * s) / len, ang]);
  }
  return out;
}

function build(theme) {
  const r = rng(1414);
  const P =
    theme === "dark"
      ? { bg: "#000000", ink: "#ffffff", accent: "#5fd4ff", muted: "#ffffff", mutedOp: 0.62 }
      : { bg: "#ffffff", ink: "#0a0c10", accent: "#0b6797", muted: "#0a0c10", mutedOp: 0.68 };

  // Skeleton of the nervous system (front view).
  const cord = [
    [CX, 186],
    [CX + 2, 240],
    [CX - 1, 300],
    [CX + 1, 350],
    [CX, 392],
  ];
  const armL = [
    [CX, 210],
    [574, 226],
    [542, 302],
    [513, 374],
    [502, 404],
  ];
  const armR = armL.map(([x, y]) => [2 * CX - x, y]);
  const legL = [
    [CX, 372],
    [616, 412],
    [600, 515],
    [591, 612],
    [579, 638],
  ];
  const legR = legL.map(([x, y]) => [2 * CX - x, y]);
  const nerves = []; // [d, width, opacity]
  const dust = [];
  const branch = (x, y, ang, len, depth, outward) => {
    const bend = (r() - 0.5) * 0.6;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    const mx = x + Math.cos(ang + bend) * len * 0.55;
    const my = y + Math.sin(ang + bend) * len * 0.55;
    nerves.push([
      `M${n(x)} ${n(y)}Q${n(mx)} ${n(my)} ${n(x2)} ${n(y2)}`,
      0.5 + depth * 0.2,
      0.3 + depth * 0.12,
    ]);
    if (depth > 0) {
      const k = 1 + Math.floor(r() * 2);
      for (let i = 0; i < k; i++)
        branch(
          x2,
          y2,
          ang + (r() - 0.5) * 1.1 + outward * 0.15,
          len * (0.5 + r() * 0.25),
          depth - 1,
          outward,
        );
    }
  };
  const limb = (pts, outward) => {
    for (const [x, y, ang] of along(pts.slice(1), 13)) {
      for (const side of [-1, 1]) {
        if (r() < 0.55)
          branch(x, y, ang + side * (0.6 + r() * 0.7), 9 + r() * 18, r() < 0.4 ? 2 : 1, outward);
      }
      if (r() < 0.8) dust.push([x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, 0.5 + r() * 0.6]);
    }
  };
  limb(armL, -1);
  limb(armR, 1);
  limb(legL, -1);
  limb(legR, 1);
  // Plexuses: several roots leave the cord and merge into each limb's nerve.
  for (const s of [-1, 1]) {
    const [sx, sy] = s < 0 ? armL[1] : armR[1];
    for (const ry of [196, 206, 216, 226]) {
      nerves.push([
        smooth([
          [CX + s, ry],
          [CX + s * 22, ry + 4 + r() * 4],
          [CX + s * 48, sy - 3 + r() * 6],
          [sx, sy],
        ]),
        0.9,
        0.62,
      ]);
    }
    const [hx, hy] = s < 0 ? legL[1] : legR[1];
    for (const ry of [346, 358, 370, 382]) {
      nerves.push([
        smooth([
          [CX + s, ry],
          [CX + s * 8, ry + 12],
          [hx - s * 6, hy - 10 + r() * 6],
          [hx, hy],
        ]),
        0.9,
        0.62,
      ]);
    }
  }
  for (let i = 0; i < 7; i++) {
    const x = CX + (i - 3) * 2.2;
    nerves.push([`M${CX} 388Q${n(x)} 405 ${n(x + (i - 3) * 1.5)} ${n(424 + r() * 10)}`, 0.6, 0.45]);
  }
  // Fingers and toes.
  for (const [pts, dir] of [
    [armL, -1],
    [armR, 1],
  ]) {
    const [hx, hy] = pts.at(-1);
    for (let i = 0; i < 5; i++)
      branch(hx, hy, Math.PI / 2 + dir * (0.55 - i * 0.24), 18 + r() * 9, 1, dir);
  }
  for (const [pts, dir] of [
    [legL, -1],
    [legR, 1],
  ]) {
    const [fx, fy] = pts.at(-1);
    for (let i = 0; i < 4; i++)
      branch(fx, fy, Math.PI / 2 + dir * (0.9 + i * 0.22), 12 + r() * 7, 0, dir);
  }
  // Intercostal nerves, curving like ribs.
  for (let y = 230; y <= 372; y += 15) {
    for (const s of [-1, 1]) {
      const reach = 74 - (y - 230) * 0.12 + r() * 8;
      nerves.push([
        `M${CX + s * 2} ${y}Q${n(CX + s * reach * 0.7)} ${n(y - 7)} ${n(CX + s * reach)} ${n(y + 13)}`,
        0.7,
        0.26,
      ]);
    }
  }
  // Cranial nerves from the brainstem.
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++)
      branch(CX + s * 3, 156 + i * 9, Math.PI / 2 + s * (1.2 - i * 0.18), 16 + r() * 10, 1, s);

  // Brain: a point cloud in two hemispheres, denser at the cortex surface, with
  // folds from a wavy density field and a few faint sulci.
  const BY = 98;
  const inBrain = (x, y) => {
    const dx = x - CX;
    const dy = y - BY;
    if (Math.abs(dx) < 2.6 && dy < 34) return -1; // longitudinal fissure
    if (dy > 24 && Math.abs(dx) < 30 - (dy - 24) * 0.2) return -1; // brainstem notch
    const ax = Math.min(Math.abs(dx), 90);
    if (dy < 0) return (dx / 90) ** 2 + (dy / 66) ** 2;
    const low = 34 + 20 * Math.sin((Math.PI * ax) / 90) ** 1.5; // temporal lobes hang lower
    return (dx / 92) ** 2 + (dy / low) ** 2;
  };
  const brain = [[], [], [], []];
  const lit = [];
  let tries = 0;
  while (brain.flat().length + lit.length < 1900 && tries++ < 80000) {
    const x = CX + (r() * 2 - 1) * 94;
    const y = BY - 66 + r() * 124;
    const e = inBrain(x, y);
    if (e < 0 || e > 1) continue;
    const dx = x - CX;
    const dy = y - BY;
    const fold =
      0.5 +
      0.5 *
        Math.sin(dx * 0.2 + Math.sin(dy * 0.16) * 3.4) *
        Math.cos(dy * 0.18 + Math.sin(dx * 0.12) * 2.6);
    if (r() > 0.12 + 0.55 * fold * fold + 0.6 * e ** 4) continue;
    const rad = 0.45 + r() * 0.95;
    if (r() < 0.12) lit.push([x, y, rad + 0.15]);
    else brain[Math.min(3, Math.floor((e + r() * 0.6) * 2.6))].push([x, y, rad]);
  }
  const sulci = [];
  for (let i = 0; i < 26; i++) {
    let x = CX + (r() < 0.5 ? -1 : 1) * (12 + r() * 74);
    let y = BY + (r() * 2 - 1) * 54;
    if (inBrain(x, y) > 0.8 || inBrain(x, y) < 0) continue;
    let a = r() * Math.PI * 2;
    const pts = [[x, y]];
    for (let k = 0; k < 6; k++) {
      a += (r() - 0.5) * 1.6;
      const nx = x + Math.cos(a) * 7;
      const ny = y + Math.sin(a) * 7;
      const e = inBrain(nx, ny);
      if (e < 0 || e > 0.92) break;
      x = nx;
      y = ny;
      pts.push([x, y]);
    }
    if (pts.length > 2) sulci.push(smooth(pts));
  }

  // Signal routes (invisible). Afferent: senses → cord → brain. Efferent: brain → limbs.
  const brainIn = [
    [CX, 186],
    [CX, 150],
    [CX, 124],
  ];
  const up = (limbPts) => smooth([...limbPts.slice().reverse(), ...brainIn]);
  const down = (limbPts) => smooth([...brainIn.slice().reverse(), ...limbPts]);
  const reflexPts = [
    armR.at(-1),
    armR[3],
    armR[2],
    armR[1],
    [CX + 2, 228],
    armR[1].map((v, i) => v + (i ? 6 : 0)),
    armR[2],
    armR[3],
    armR.at(-1),
  ];
  const routes = [
    // id, d, colour, begin, dur
    ["aL", up(armL), "accent", 0.2, 1.9],
    ["aR", up(legR), "accent", 0.35, 2.0],
    ["aL2", up(legL), "accent", 0.5, 1.9],
    ["rx", smooth(reflexPts), "accent", 0.3, 1.8],
    ["eR", down(armR), "ink", 2.6, 1.8],
    ["eL", down(legL), "ink", 2.75, 1.95],
    ["eR2", down(legR), "ink", 2.9, 1.9],
  ];

  const callouts = [
    // anchor, label y, side, biology, real part
    [[580, 58], 60, -1, "CORTEX", "Claude Code + the nervo-design skill"],
    [[CX - 10, 124], 160, -1, "THALAMUS", "MCP server · 6 read-only tools"],
    [[CX - 1, 300], 300, -1, "SPINAL CORD", "signal bus + .nervo/events.jsonl"],
    [armL.at(-1), 430, -1, "SENSES", "Claude Code hooks"],
    [[708, 84], 84, 1, "MEMORY", "30 design rules · 10 patterns"],
    [[CX + 2, 228], 236, 1, "REFLEX ARC", "design linter · 26 checks"],
    [legR.at(-1), 600, 1, "MOTOR", "nervo init + 2 scaffolds"],
  ];

  const circles = (pts) =>
    pts.map(([x, y, rad]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rad)}"/>`).join("");
  const out = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">`,
    `<title id="t">Nervo: an illustrated nervous system</title>`,
    `<desc id="d">Illustration, not a screenshot. A point-cloud brain, spinal cord and branching nerves. Signals travel in from the hands and feet to the brain, a reflex loops through the spinal cord, then actions travel out. Labels map body parts to Nervo: cortex is Claude Code, thalamus the MCP server, memory the rule catalog, spinal cord the signal bus, senses the hooks, reflex arc the linter, motor the scaffolds.</desc>`,
    `<style>`,
    `.f{font-family:Inter,"Segoe UI","Helvetica Neue",Arial,sans-serif}`,
    `.lab{font-size:15px;letter-spacing:3px;font-weight:600;fill:${P.accent}}`,
    `.sub{font-size:17px;font-weight:300;fill:${P.muted};fill-opacity:${P.mutedOp + 0.2}}`,
    `.tiny{font-size:13px;letter-spacing:3px;fill:${P.muted};fill-opacity:${P.mutedOp}}`,
    `.lit{animation:on .7s ease-out 2.1s both}`,
    `.end{animation:on .5s ease-out 4.5s both}`,
    `.dot{opacity:0;animation:life var(--d) linear var(--b) both}`,
    `@keyframes on{from{opacity:0}to{opacity:1}}`,
    `@keyframes life{0%{opacity:0}8%{opacity:1}88%{opacity:1}100%{opacity:0}}`,
    `@media (prefers-reduced-motion:reduce){.lit,.end{animation:none}.dot{display:none}}`,
    `</style>`,
    `<rect width="${W}" height="${H}" fill="${P.bg}"/>`,
  );
  // Nerves.
  out.push(`<g fill="none" stroke="${P.ink}" stroke-linecap="round">`);
  const byStyle = new Map();
  for (const [d, w, o] of nerves) {
    const k = `${n(w)}|${n(o)}`;
    byStyle.set(k, `${byStyle.get(k) ?? ""}${d}`);
  }
  for (const [k, d] of byStyle) {
    const [w, o] = k.split("|");
    out.push(`<path d="${d}" stroke-width="${w}" stroke-opacity="${o}"/>`);
  }
  for (const pts of [armL, armR, legL, legR])
    out.push(`<path d="${smooth(pts.slice(1))}" stroke-width="1.4" stroke-opacity=".85"/>`);
  out.push(`<path d="M${CX} 150L${CX} 188" stroke-width="3.2" stroke-opacity=".9"/>`);
  out.push(
    `<path d="${smooth(cord)}" stroke="${P.accent}" stroke-width="6" stroke-opacity=".18"/>`,
  );
  out.push(`<path d="${smooth(cord)}" stroke-width="2.4"/>`);
  out.push(`</g>`);
  out.push(`<g fill="${P.ink}" fill-opacity=".55">${circles(dust)}</g>`);
  // Brain.
  out.push(
    `<path d="${sulci.join("")}" fill="none" stroke="${P.ink}" stroke-width=".7" stroke-opacity=".22"/>`,
  );
  [0.3, 0.5, 0.72, 0.95].forEach((o, i) => {
    out.push(`<g fill="${P.ink}" fill-opacity="${o}">${circles(brain[i])}</g>`);
  });
  out.push(`<g class="lit" fill="${P.accent}">${circles(lit)}</g>`);
  // Callouts.
  out.push(`<g class="f">`);
  for (const [[ax, ay], ly, side, lab, sub] of callouts) {
    const edge = side < 0 ? 430 : 850;
    const elbow = side < 0 ? Math.min(ax - 26, 520) : Math.max(ax + 26, 760);
    out.push(
      `<polyline points="${n(ax)},${n(ay)} ${elbow},${ly} ${edge},${ly}" fill="none" stroke="${P.ink}" stroke-opacity=".45" stroke-width="1"/>`,
      `<circle cx="${n(ax)}" cy="${n(ay)}" r="4" fill="${P.bg}" stroke="${P.accent}" stroke-width="1.5"/>`,
      `<text x="${side < 0 ? edge - 10 : edge + 10}" y="${ly - 5}" text-anchor="${side < 0 ? "end" : "start"}" class="lab">${lab}</text>`,
      `<text x="${side < 0 ? edge - 10 : edge + 10}" y="${ly + 17}" text-anchor="${side < 0 ? "end" : "start"}" class="sub">${sub}</text>`,
    );
  }
  out.push(
    `<text x="56" y="52" class="tiny">FIG. 01 · ILLUSTRATION</text>`,
    `<text x="56" y="616" font-size="40" font-weight="200" letter-spacing="14" fill="${P.ink}">NERVO</text>`,
    `<text x="58" y="644" class="lab">WORLD NERVOUS SYSTEM</text>`,
    `<circle cx="1062" cy="47" r="4" fill="${P.accent}"/><text x="1074" y="52" class="tiny">AFFERENT · IN</text>`,
    `<circle cx="1062" cy="71" r="4" fill="${P.ink}"/><text x="1074" y="76" class="tiny">EFFERENT · OUT</text>`,
    `</g>`,
  );
  // Terminal markers that light when the efferent wave arrives.
  out.push(`<g class="end" fill="none" stroke="${P.ink}" stroke-width="1.2">`);
  for (const [x, y] of [armR.at(-1), legL.at(-1), legR.at(-1)])
    out.push(`<circle cx="${x}" cy="${y}" r="7"/>`);
  out.push(`</g>`);
  // Signal wave.
  out.push(`<g fill="none">${routes.map(([id, d]) => `<path id="${id}" d="${d}"/>`).join("")}</g>`);
  for (const [id, , col, b, dur] of routes) {
    const fill = col === "accent" ? P.accent : P.ink;
    out.push(
      `<g class="dot" style="--b:${b}s;--d:${dur}s"><circle r="9" fill="${fill}" fill-opacity=".18"/><circle r="3.4" fill="${fill}"/>`,
      `<animateMotion dur="${dur}s" begin="${b}s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".4 0 .6 1"><mpath href="#${id}"/></animateMotion></g>`,
    );
  }
  out.push(`</svg>`);
  return `${out.join("\n")}\n`;
}

for (const theme of ["dark", "light"]) {
  const svg = build(theme);
  writeFileSync(new URL(`../docs/assets/nervo-hero-${theme}.svg`, import.meta.url), svg);
  console.log(`docs/assets/nervo-hero-${theme}.svg  ${(svg.length / 1024).toFixed(1)} KB`);
}
