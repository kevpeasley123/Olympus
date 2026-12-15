import type { OrbitGraph } from "../../services/orbitGraph";
import { invoke } from "@tauri-apps/api/core";
import { OrbitMap, type OrbitQuote } from "./OrbitMap";

interface Props {
  graph: OrbitGraph;
  warning?: string;
  initialId?: string;
  onInspect: (id: string) => void;
  onRead: (id: string) => Promise<"native" | "unsupported">;
  onProject: (id: string) => void;
  onClose: () => void;
}

// Opening the map uses its existing metadata snapshot. Only a separate
// explicit action can request a local excerpt for a specific revision.
export default function CommandOrbit(controls: Props) {
  return <OrbitMap {...controls} onQuote={revision =>
    invoke<OrbitQuote | null>("memory_orbit_excerpt", { revision })
  } />;
}
