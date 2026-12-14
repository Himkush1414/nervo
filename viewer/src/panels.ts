/**
 * Floating glass panels (round 5 B, round 6 section 2): drag one by its header, close it,
 * or pin it so Esc and other panels leave it open. A panel never comes to rest over the
 * figure's centre, and each remembers where it was put.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

/** The figure's centre that panels keep clear of: a middle column, 15 to 80 % down. */
export function centreZone(view: Size): Box {
  const w = Math.min(360, view.w * 0.3);
  return { x: (view.w - w) / 2, y: view.h * 0.15, w, h: view.h * 0.65 };
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Where a panel dropped at `box` comes to rest: inside the window, and pushed sideways out
 * of the centre zone, towards the side it was dropped on. A window too narrow to keep the
 * centre clear leaves the panel where it is (the panel wins over the figure there).
 */
export function placePanel(box: Box, view: Size, margin = 8): Box {
  const x0 = Math.min(Math.max(margin, box.x), Math.max(margin, view.w - box.w - margin));
  const y = Math.min(Math.max(margin, box.y), Math.max(margin, view.h - box.h - margin));
  let x = x0;
  const zone = centreZone(view);
  if (overlaps({ x, y, w: box.w, h: box.h }, zone)) {
    const left = zone.x - box.w - margin;
    const right = zone.x + zone.w + margin;
    const canLeft = left >= margin;
    const canRight = right + box.w <= view.w - margin;
    const leftHalf = x + box.w / 2 < view.w / 2;
    if (canLeft && (leftHalf || !canRight)) x = left;
    else if (canRight) x = right;
  }
  return { x, y, w: box.w, h: box.h };
}

/**
 * Runs `fn` at most once per animation frame with the latest arguments, so pointer
 * handlers never do more work than the screen can show (round 7 B).
 */
export function perFrame<A extends unknown[]>(
  fn: (...args: A) => void,
): ((...args: A) => void) & { flush(): void; cancel(): void } {
  let pending: A | undefined;
  let handle: number | undefined;
  const raf =
    typeof requestAnimationFrame === "function"
      ? requestAnimationFrame
      : (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 16);
  const caf =
    typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : window.clearTimeout;
  const run = () => {
    handle = undefined;
    const args = pending;
    pending = undefined;
    if (args) fn(...args);
  };
  const call = (...args: A) => {
    pending = args;
    if (handle === undefined) handle = raf(run);
  };
  return Object.assign(call, {
    flush() {
      if (handle !== undefined) caf(handle);
      run();
    },
    cancel() {
      if (handle !== undefined) caf(handle);
      handle = undefined;
      pending = undefined;
    },
  });
}

export interface FloatOptions {
  panel: HTMLElement;
  /** The header: dragging it moves the panel; the pin and close buttons are added to it. */
  head: HTMLElement;
  /** The panel's name, for the buttons' labels ("Pin Brain"). */
  title: string;
  /** Where positions and pins are remembered (localStorage), when the browser allows it. */
  store?: Pick<Storage, "getItem" | "setItem">;
  /** The close button was pressed. */
  onClose(): void;
  /** Pinned or unpinned. */
  onPin?(pinned: boolean): void;
}

export interface Floating {
  readonly pinned: boolean;
  /** Puts the panel back where it was left (call after it opens). */
  restore(): void;
}

const svgIcon = (name: string) => {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "icon icon--sm");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", `icons.svg#i-${name}`);
  svg.append(use);
  return svg;
};

export function makeFloating(o: FloatOptions): Floating {
  const key = `nervo.panel.${o.panel.id}`;
  const read = (): { x?: number; y?: number; pinned?: boolean } => {
    try {
      return JSON.parse(o.store?.getItem(key) ?? "{}") as { x?: number; y?: number };
    } catch {
      return {};
    }
  };
  const write = (patch: { x?: number; y?: number; pinned?: boolean }) => {
    try {
      o.store?.setItem(key, JSON.stringify({ ...read(), ...patch }));
    } catch {
      // Private mode or a full store: the panel still works, it just forgets.
    }
  };
  let pinned = read().pinned === true;

  const tools = document.createElement("span");
  tools.className = "panel-tools";
  const pin = document.createElement("button");
  pin.type = "button";
  pin.className = "panel-btn panel-pin";
  pin.setAttribute("aria-label", `Pin ${o.title}`);
  pin.title = `Pin: stays open through Esc and other panels`;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "panel-btn panel-close";
  close.setAttribute("aria-label", `Close ${o.title}`);
  close.append(svgIcon("x"));
  tools.append(pin, close);
  o.head.append(tools);
  o.head.classList.add("panel-head");
  o.panel.classList.add("panel");

  const showPin = () => {
    pin.setAttribute("aria-pressed", String(pinned));
    pin.replaceChildren(svgIcon(pinned ? "pin-off" : "pin"));
    o.panel.classList.toggle("is-pinned", pinned);
  };
  showPin();
  pin.addEventListener("click", () => {
    pinned = !pinned;
    write({ pinned });
    showPin();
    o.onPin?.(pinned);
  });
  close.addEventListener("click", () => o.onClose());

  const view = () => ({ w: window.innerWidth, h: window.innerHeight });
  // A moved panel is pinned at the window's top left and placed with `translate`, so
  // dragging it moves a compositor layer and never reflows the page.
  const put = (b: Box) => {
    o.panel.classList.add("is-moved");
    o.panel.style.translate = `${Math.round(b.x)}px ${Math.round(b.y)}px`;
  };
  const follow = perFrame((b: Box) => put(b));

  let drag: { dx: number; dy: number; w: number; h: number; id: number } | undefined;
  o.head.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    if (ev.target instanceof Element && ev.target.closest("button, input, select, a, summary"))
      return;
    const r = o.panel.getBoundingClientRect();
    drag = {
      dx: ev.clientX - r.left,
      dy: ev.clientY - r.top,
      w: r.width,
      h: r.height,
      id: ev.pointerId,
    };
    try {
      o.head.setPointerCapture?.(ev.pointerId);
    } catch {
      // A synthetic or already-ended pointer: dragging still follows the head's events.
    }
    o.panel.classList.add("is-dragging");
    ev.preventDefault();
  });
  o.head.addEventListener("pointermove", (ev) => {
    if (!drag) return;
    follow({ x: ev.clientX - drag.dx, y: ev.clientY - drag.dy, w: drag.w, h: drag.h });
  });
  const drop = (ev: PointerEvent) => {
    if (!drag) return;
    follow.cancel();
    const at = placePanel(
      { x: ev.clientX - drag.dx, y: ev.clientY - drag.dy, w: drag.w, h: drag.h },
      view(),
    );
    put(at);
    write({ x: Math.round(at.x), y: Math.round(at.y) });
    try {
      o.head.releasePointerCapture?.(drag.id);
    } catch {
      // Nothing was captured.
    }
    drag = undefined;
    o.panel.classList.remove("is-dragging");
  };
  o.head.addEventListener("pointerup", drop);
  o.head.addEventListener("pointercancel", drop);

  return {
    get pinned() {
      return pinned;
    },
    restore() {
      const saved = read();
      if (saved.x === undefined || saved.y === undefined) return;
      const r = o.panel.getBoundingClientRect();
      put(placePanel({ x: saved.x, y: saved.y, w: r.width, h: r.height }, view()));
    },
  };
}
