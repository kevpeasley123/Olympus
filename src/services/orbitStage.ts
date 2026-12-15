import { orbitDrawing, type MapPick, type OrbitView } from "./orbitDrawing";
import type { OrbitGraph } from "./orbitGraph";
import { clamp, focusAngle, focusTurn, home, orbitTurn, rotate, type Point, type Pose } from "./orbitLayout";

export interface OrbitState extends OrbitView {
  graph: OrbitGraph;
  playing: boolean;
  reduced: boolean;
  speed: number;
}
interface Gesture {
  x: number; y: number; lastX: number; at: number;
  id: number; origin: Pose; moved: boolean; target: MapPick | null;
}

export function orbitStage(canvas: HTMLCanvasElement, img: HTMLImageElement,
  activate: (hit: MapPick) => void, tooltip: (hit: MapPick | null, x: number, y: number) => void) {
  const drawing = orbitDrawing(canvas, img);
  const events = new AbortController();
  const opts = { signal: events.signal };
  let state: OrbitState | undefined;
  let pose: Pose = home, zoom = 1, time = 0, velocity = 0, previous = 0, raf = 0;
  let pivot: Point | undefined, gesture: Gesture | null = null, hover: MapPick | null = null;
  let previewing: MapPick | null = null;
  let regroup: number | undefined;
  let transition: { start: number; from: Pose; point: Point; zoom: number; spin: number } | null = null;
  let tipTimer: number | undefined;
  let pointerX = 0, pointerY = 0;
  let dirty = true, disposed = false;
  const horizontal = { x: 0, y: 1, z: 0 }, vertical = { x: 1, y: 0, z: 0 };

  function invalidate() {
    dirty = true;
    if (!disposed && !raf && !document.hidden && state) raf = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    raf = 0;
    if (!state || disposed || document.hidden) return;
    const dt = previous ? clamp((now - previous) / 1000, 0, .1) : 0;
    previous = now;
    const moving = state.playing && !gesture && (!hover || hover.type === "home") && !transition;
    if (moving) {
      time += dt * state.speed;
      pose = orbitTurn(pose, dt * state.speed, pivot);
      dirty = true;
    }
    if (Math.abs(velocity) > .008 && !gesture && !hover && !transition) {
      pose = rotate(pose, horizontal, dt * velocity);
      velocity *= Math.exp(-dt * 7.3); dirty = true;
    } else if (!gesture) velocity = 0;
    if (transition) {
      const { start, from, point, zoom: initial } = transition;
      const t = clamp((now - start) / 620, 0, 1), u = t * t * (3 - 2 * t);
      pose = focusTurn(from, point, u, transition.spin); zoom = initial + (1 - initial) * u;
      if (t >= 1) transition = null;
      dirty = true;
    }
    if (regroup !== undefined) {
      const t = clamp((now - regroup) / 520, 0, 1);
      drawing.fly(t * t * (3 - 2 * t));
      if (t >= 1) regroup = undefined;
      dirty = true;
    }
    if (dirty) { drawing.paint(pose, zoom, time, hover ?? previewing, moving && !state.reduced); dirty = false }
    if (moving || transition || velocity || regroup !== undefined || state.playing && !gesture && !hover) raf = requestAnimationFrame(tick);
    else previous = 0;
  }
  function clearHover() {
    window.clearTimeout(tipTimer);
    if (hover) { hover = null; tooltip(null, 0, 0); invalidate() }
    canvas.style.cursor = "grab";
  }
  const destination = (path?: string[]) => path?.[path.length - 1];
  function update(next: OrbitState) {
    const change = next.focus !== state?.focus || next.section !== state?.section || destination(next.path) !== destination(state?.path);
    const active = next.playing && !next.reduced;
    if (next.graph !== state?.graph || change || next.selected !== state?.selected || next.panel !== state?.panel) {
      const animate = !!state && active && next.scope !== state.scope;
      regroup = animate ? performance.now() : undefined;
      drawing.update(next.graph, next, animate);
      if (hover) clearHover();
    } else if (!active && regroup !== undefined) { drawing.fly(1); regroup = undefined }
    const anchor = next.focus ?? next.graph.sections.find(s => s.id === next.section)?.anchor;
    pivot = anchor ? drawing.point(anchor) : undefined;
    if (change || state?.playing !== next.playing || state?.reduced !== next.reduced) {
      clearHover(); velocity = 0; transition = null;
      if (change && pivot) {
        const neighbors: Point[] = [];
        for (const id of next.selected ?? []) {
          if (id === anchor) continue;
          const target = drawing.point(id);
          if (target) neighbors.push(target);
          if (neighbors.length === 24) break;
        }
        const spin = focusAngle(pose, pivot, neighbors);
        if (next.reduced || !next.playing) { pose = focusTurn(pose, pivot, 1, spin); zoom = 1 }
        else transition = { start: performance.now(), from: pose, point: pivot, zoom, spin };
      }
    }
    const first = !state;
    state = next;
    if (first && !document.hidden) {
      drawing.paint(pose, zoom, time, null);
      dirty = false;
    }
    invalidate();
  }
  function reset() {
    regroup = undefined; drawing.fly(1);
    previewing = null; clearHover(); velocity = 0; transition = null; pose = home; zoom = 1; time = 0; invalidate();
  }
  function resize() {
    const bounds = canvas.getBoundingClientRect();
    if (!drawing.resize(bounds.width, bounds.height, window.devicePixelRatio)) return;
    clearHover();
    if (state && !document.hidden) drawing.paint(pose, zoom, time, null);
    invalidate();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function at(e: PointerEvent) {
    const b = canvas.getBoundingClientRect();
    return drawing.pick(e.clientX - b.left, e.clientY - b.top);
  }
  canvas.addEventListener("pointerdown", e => {
    if (gesture || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    gesture = {
      x: e.clientX, y: e.clientY, lastX: e.clientX, at: e.timeStamp, id: e.pointerId,
      origin: pose, target: at(e), moved: false
    };
    velocity = 0; transition = null; clearHover(); canvas.style.cursor = "grabbing";
  }, opts);
  canvas.addEventListener("pointermove", e => {
    if (!gesture) {
      if (e.pointerType !== "mouse" || transition || regroup !== undefined) return;
      pointerX = e.clientX; pointerY = e.clientY;
      const hit = at(e);
      if (hit?.type === hover?.type && hit && hover && ("id" in hover && "id" in hit ? hover.id === hit.id : true)) return;
      clearHover();
      if (!hit) return;
      canvas.style.cursor = "pointer";
      hover = hit; velocity = 0; invalidate();
      tipTimer = window.setTimeout(() => { if (hover === hit) tooltip(hit, pointerX, pointerY) }, hit.type === "star" ? 140 : 285);
      return;
    }
    if (gesture.id !== e.pointerId) return;
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
    if (Math.hypot(dx, dy) > 4) gesture.moved = true;
    if (!gesture.moved) return;
    const radius = Math.max(40, drawing.radius());
    pose = rotate(rotate(gesture.origin, horizontal, dx / radius), vertical, -dy / radius);
    const elapsed = e.timeStamp - gesture.at;
    if (elapsed > 6) {
      velocity = state?.reduced || !state?.playing ? 0 : clamp((e.clientX - gesture.lastX) * 1000 / (elapsed * radius), -2.3, 2.3);
      gesture.at = e.timeStamp; gesture.lastX = e.clientX;
    }
    invalidate();
  }, opts);
  canvas.addEventListener("pointerleave", () => { if (!gesture) clearHover() }, opts);
  canvas.addEventListener("pointerup", e => {
    if (!gesture || e.pointerId !== gesture.id) return;
    const { at: timestamp, moved, target } = gesture;
    gesture = null; canvas.style.cursor = "grab";
    if (e.timeStamp - timestamp > 100) velocity = 0;
    if (!moved && target) {
      if (target.type === "home") reset();
      activate(target);
    }
    invalidate();
  }, opts);
  function cancel() {
    if (gesture) { gesture = null; velocity = 0; clearHover(); invalidate() }
  }
  canvas.addEventListener("lostpointercapture", cancel, opts);
  canvas.addEventListener("pointercancel", cancel, opts);
  canvas.addEventListener("wheel", e => {
    e.preventDefault(); transition = null; clearHover();
    zoom = clamp(zoom * Math.exp(-e.deltaY * .001), .73, 1.85); invalidate();
  }, { ...opts, passive: false });
  canvas.addEventListener("keydown", e => {
    const key = e.key;
    if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "+", "=", "-", "Home"].includes(key)) return;
    e.preventDefault(); velocity = 0; transition = null; clearHover();
    if (key === "Home") { reset(); activate({ type: "home", resetOnly: true }); return }
    pose = rotate(pose, horizontal, key === "ArrowLeft" ? -.18 : key === "ArrowRight" ? .18 : 0);
    pose = rotate(pose, vertical, key === "ArrowUp" ? .14 : key === "ArrowDown" ? -.14 : 0);
    zoom = clamp(zoom + (key === "+" || key === "=" ? .12 : key === "-" ? -.12 : 0), .73, 1.85);
    invalidate();
  }, opts);
  document.addEventListener("visibilitychange", () => {
    if (raf) cancelAnimationFrame(raf);
    raf = previous = 0; clearHover(); invalidate();
  }, opts);
  // A row accents its actual object as it travels. Only direct pointing
  // on the canvas holds rotation, so browsing the list keeps depth visible.
  function preview(id?: string) {
    previewing = id ? { type: "star", id } : null;
    invalidate();
  }
  return {
    reset, update, preview, redraw: invalidate, dispose() {
      disposed = true; observer.disconnect(); events.abort();
      cancelAnimationFrame(raf); window.clearTimeout(tipTimer);
    }
  };
}
