import type { OrbitKind } from "./orbitGraph";

// One mapping for the compact WebGL field, orbit, filters and inspector.
export const tints: Record<OrbitKind, string> = {
  project: "#ffbd50", note: "#48d5ff", decision: "#ff6489", file: "#afc6df",
  agent: "#bd88ff", skill: "#59ed9d", folder: "#728bff", tool: "#ff8955"
};

// Size describes the footprint of the project in this snapshot. Use the
// projected area, with a minimum for empty projects and a bounded maximum.
export function projectRadius(items: number) {
  const mass = Math.max(0, items);
  return Math.sqrt(49 + 576 * mass / (mass + 160));
}
export function projectLabel(title: string, count?: number) {
  return count == null ? title : title + " · " + count + (count === 1 ? " item" : " items");
}
