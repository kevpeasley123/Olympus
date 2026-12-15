import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Sparkles, ChevronDown, ChevronRight, ArrowLeft, ArrowUpRight, Pause, Play, RotateCcw, Search, X } from "lucide-react";
import { orbitTypes, selectOrbit, traceOrbit, TRACE_LIMIT, type OrbitGraph, type OrbitFilter, type OrbitKind, type OrbitNode } from "../../services/orbitGraph";
import { linkedThreadOrbit, threadOrbit, threadSizes, titleTopics } from "../../services/orbitThreads";
import { orbitStage } from "../../services/orbitStage";
import { projectLabel, tints } from "../../services/orbitPalette";
import type { MapPick } from "../../services/orbitDrawing";
import { STAR_LIMIT } from "../../services/orbitLayout";
import altar from "../../assets/olympus-altar-v5.png";
import "./orbitMap.css";

type View = OrbitFilter & { from?: string; to?: string; scope?: string; linked?: boolean; topic?: string; focus?: string; browse?: boolean; index?: boolean };
export type OrbitQuote = { text: string; line: number; truncated: boolean };
type ReadQuote = (revision: string) => Promise<OrbitQuote | null>;
interface Props {
  onQuote?: ReadQuote;
  graph: OrbitGraph;
  initialId?: string;
  onClose?: () => void;
  onInspect?: (id: string) => void;
  onRead?: (id: string) => Promise<"native" | "unsupported">;
  onProject?: (id: string) => void;
  warning?: string;
}
const plurals: Record<OrbitKind, string> = {
  decision: "Decisions", note: "Notes", skill: "Skills", file: "Files",
  folder: "Folders", agent: "Agents", tool: "Tools", project: "Projects"
};
const kinds = Object.keys(plurals) as OrbitKind[];
function Dot({ kind }: { kind: OrbitKind }) {
  return <i style={{ background: tints[kind], color: tints[kind] }} />;
}

// This component is keyed by both star and revision. Navigating away drops
// the quotation, even when a slow native read settles after the next pick.
function SourceQuote({ revision, read }: { revision: string; read: ReadQuote }) {
  const [value, setValue] = useState<OrbitQuote | "busy" | "error" | null>(null);
  const open = !!value && typeof value === "object";
  async function toggle() {
    if (open) { setValue(null); return }
    setValue("busy");
    try { setValue(await read(revision) ?? "error") }
    catch { setValue("error") }
  }
  return <div className="orbit-excerpt">
    <button type="button" className="orbit-action" onClick={() => void toggle()}
      disabled={value === "busy"} aria-expanded={open}>
      {open ? "Hide excerpt" : value === "busy" ? "Reading…" : "Show excerpt"}
    </button>
    {value === "error" && <div role="status" className="orbit-stat">This excerpt is unavailable.</div>}
    {open && <blockquote className="orbit-quote" role="status">
      {value.text}{value.truncated && !/[.!?…]["'”’)\]]*$/u.test(value.text) && "…"}
      <cite>Line {value.line}{value.truncated ? " · Excerpt shortened" : ""}</cite>
    </blockquote>}
  </div>;
}

export function OrbitMap({ graph: source, initialId, onClose, onInspect, onRead, onQuote, onProject, warning }: Props) {
  const media = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)"), []);
  const [reduced, setReduced] = useState(media.matches);
  const [playing, setPlaying] = useState(!media.matches);
  const [lights, setLights] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState<View>(initialId ? { focus: initialId } : {});
  const [limit, setLimit] = useState(36);
  const [readError, setReadError] = useState("");
  const request = useRef(0);
  async function readNote(id: string) {
    const current = ++request.current;
    setReadError("");
    try {
      if (await onRead?.(id) === "unsupported" && current === request.current) setReadError("Open notes in the desktop app.");
    } catch { if (current === request.current) setReadError("The note could not be opened.") }
  }
  const [failed, setFailed] = useState(false);
  const [tip, setTip] = useState<{ hit: MapPick; x: number; y: number } | null>(null);
  const [ready, setReady] = useState(false);
  const trail = useRef<View[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const stage = useRef<ReturnType<typeof orbitStage> | null>(null);
  const scope = source.sections.find(s => s.id === view.scope);
  const thread = useMemo(() => scope ? threadOrbit(source, scope.id) : null, [source, scope]);
  const linked = useMemo(() => thread ? linkedThreadOrbit(thread) : null, [thread]);
  const graph = (view.linked && linked) || thread || source;
  const scoped = graph !== source;
  const byLink = graph === linked;
  const group = { scope: view.scope, linked: byLink };
  const stateNode = view.focus ? graph.nodes.get(view.focus) : undefined;
  const start = view.from ? graph.nodes.get(view.from) : undefined;
  const destination = view.to ? graph.nodes.get(view.to) : undefined;
  const picking = !!start && !view.to;
  const routes = useMemo(() => start ? traceOrbit(graph, start.id) : null, [graph, start]);
  const path = destination ? routes?.get(destination.id) : undefined;
  const section = graph.sections.find(s => s.id === (stateNode?.section ?? view.section));
  const center = section?.linked ? section.anchor : undefined;
  const anchorNode = center ? graph.nodes.get(center) : undefined;
  const direct = useMemo(() => center ? new Map(graph.byId.get(center)?.map((e, i) => [e.id, { ...e, rank: i }])) : null, [graph, center]);
  const visible = !!(view.from || view.browse || view.scope || view.focus || view.kind || view.section || view.index || view.term);
  const directory = !!(scoped && !view.section && !view.kind && !view.browse && !view.term && !view.topic);
  const subjects = useMemo(() => scope && scoped ? titleTopics(graph.nodes.values(), scope.title) : [], [graph, scope, scoped]);
  const matches = useMemo(() => {
    if (!visible || view.to || view.focus || view.index || directory) return [];
    const all = selectOrbit(graph, view);
    if (start && routes) {
      const targets = all.filter(n => n.id !== start.id);
      if (!view.term) targets.sort((a, b) => (routes.get(a.id)?.length ?? 99) - (routes.get(b.id)?.length ?? 99));
      return targets;
    }
    if (center && direct) return all.filter(n => n.id !== center)
      .sort((a, b) => (direct.get(a.id)?.rank ?? Infinity) - (direct.get(b.id)?.rank ?? Infinity));
    if (!view.topic) return all;
    const topic = subjects.find(t => t.label === view.topic);
    return all.filter(n => topic?.ids.has(n.id));
  }, [view, graph, visible, directory, subjects, start, routes, center, direct]);
  const connected = stateNode ? graph.byId.get(stateNode.id) : undefined;
  const selected = useMemo(() => {
    if (start && view.to) return new Set(path ?? [start.id, view.to]);
    if (start && view.term) return new Set([start.id, ...matches.map(n => n.id)]);
    if (stateNode) return new Set([stateNode.id, ...(graph.byId.get(stateNode.id) ?? []).map(n => n.id)]);
    if (center) return new Set([center, ...matches.map(n => n.id)]);
    if (view.section || view.kind || view.term || view.topic) return new Set(matches.map(n => n.id));
    return null;
  }, [graph, view, matches, stateNode, start, path, center]);
  const totals = useMemo(() => {
    const counts = threadSizes(graph);
    for (const { kind } of graph.nodes.values()) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    return counts;
  }, [graph]);
  function switchView(next: View, save = true) {
    if (save) {
      if (visible) trail.current.push(view);
      if (trail.current.length > 60) trail.current.shift();
    } else trail.current.length = 0;
    setView(next);
  }
  function choose(id: string) {
    if (start && picking) {
      if (id !== start.id) switchView({ from: start.id, to: id });
    } else switchView({ focus: id });
  }
  function openGroup(id: string) {
    if (!scoped && threadOrbit(source, id)) switchView({ scope: id });
    else switchView({ ...group, section: id });
  }
  function closePanel() {
    switchView({}, false); canvas.current?.focus({ preventScroll: true });
  }
  function reset() {
    closePanel(); stage.current?.reset();
  }
  const selectRef = useRef<(hit: MapPick) => void>(() => { });
  selectRef.current = hit => {
    if (hit.type === "home") {
      if (!visible && onClose && !hit.resetOnly) onClose();
      else closePanel();
    }
    else if (view.focus !== hit.id) choose(hit.id);
  };
  useLayoutEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement;
    element.showModal();
    canvas.current?.focus({ preventScroll: true });
    return () => {
      element.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const changed = () => { setReduced(media.matches); setPlaying(!media.matches) };
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, [media]);
  useEffect(() => {
    const img = new Image();
    let live = true;
    img.src = altar;
    void img.decode().then(() => {
      if (!live || !canvas.current) return;
      stage.current = orbitStage(canvas.current, img, hit => selectRef.current(hit),
        (hit, x, y) => setTip(hit ? { hit, x, y } : null));
      setReady(true);
      void document.fonts.ready.then(() => { if (live) stage.current?.redraw() });
    }).catch(() => { if (live) setFailed(true) });
    return () => { live = false; stage.current?.dispose(); stage.current = null };
  }, []);
  useLayoutEffect(() => {
    if (!ready) return;
    stage.current?.update({ graph, playing, speed, reduced, scope: scoped ? (byLink ? 'links/' : 'types/') + view.scope : undefined, panel: visible, selected, path, focus: stateNode?.id ?? start?.id, section: view.section });
  }, [ready, graph, playing, speed, reduced, visible, selected, stateNode, view.section, scoped, byLink, view.scope, start, path]);
  useLayoutEffect(() => {
    ++request.current;
    setReadError("");
    stage.current?.preview();
    setLimit(36);
    if (panel.current) panel.current.scrollTop = 0;
    if (view.from && !view.to) search.current?.focus({ preventScroll: true });
    if (view.focus || view.to || view.section || view.index || view.kind || view.topic || directory) panel.current?.focus({ preventScroll: true });
  }, [view, directory]);
  const listRow = (n: OrbitNode, label?: string, showPath = false, evidence?: string[]) =>
    <button type="button" key={n.id} className="orbit-row" onClick={() => choose(n.id)}
      onPointerEnter={e => { if (e.pointerType === "mouse") stage.current?.preview(n.id) }}
      onPointerLeave={() => stage.current?.preview()} onFocus={() => stage.current?.preview(n.id)}
      onBlur={() => stage.current?.preview()} data-linked={tip?.hit.type === "star" && tip.hit.id === n.id || undefined}>
      <Dot kind={n.kind} />
      <span>{n.title}{n.recordedAt ? <small>{n.recordedAt}{n.revised ? " · Revised" : ""}</small> : showPath && n.source && <small>{n.source}</small>}</span>
      <em title={evidence?.join(" · ")} aria-label={evidence?.join(", ")}>{label ?? n.category ?? orbitTypes[n.kind]}{evidence && " +" + (evidence.length - 1)}</em><ChevronRight />
    </button>;
  const more = (total: number) => limit < total && <button type="button" className="orbit-action" onClick={() => setLimit(n => n + 36)}>Show more · {total - limit}</button>;
  const tipStar = tip?.hit.type === "star" ? graph.nodes.get(tip.hit.id) : undefined;
  const tipName = tipStar ? projectLabel(tipStar.title, tipStar.projectSize) :
    tip?.hit.type === "home" ? (!visible && onClose ? "Return to Command" : "Reset orbit") : null;
  const filterName = view.topic ? view.topic : view.kind ? plurals[view.kind] : view.section ? section?.title : view.term ? "Matches" : "All stars";
  const note = stateNode && (stateNode.kind === "note" || stateNode.kind === "decision");
  const origin = stateNode?.source;
  const shortSource = note && origin?.endsWith(".md") ? origin.split("/").slice(0, -1).join(" / ") : origin;
  const summary = stateNode?.category ?
    [stateNode.revised && stateNode.status?.split(" · ")[0], stateNode.recordedAt].filter(Boolean).join(" · ") : stateNode?.status;
  const latest = source.work[0];
  const current = latest && source.nodes.get(latest.target);
  const canReturn = trail.current.length > 0;
  return <dialog ref={dialog} className="orbit-view" aria-label="Olympus orbit" aria-modal="true"
    onCancel={e => { e.preventDefault(); if (onClose) onClose(); else reset() }}
    onKeyDown={e => {
      // A second native dialog cancel can be non-cancelable in Chromium.
      // In the standalone preview Escape returns home and keeps the map open.
      if (e.key === "Escape" && !onClose) {
        e.preventDefault(); e.stopPropagation(); reset(); return;
      }
      if (e.target === search.current || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); search.current?.focus() }
      if (e.key === " " && e.target === canvas.current) { e.preventDefault(); setPlaying(x => !x) }
    }}>
    <canvas data-lights={lights && !reduced ? "on" : "off"} tabIndex={0} ref={canvas} aria-label="Rotating star field. Arrows to turn, plus and minus to zoom, Space to pause, Home to reset. Search reaches every star." />
    <header className="orbit-top">
      <div className="orbit-brand">Olympus</div>
      <button type="button" className="orbit-threads" aria-expanded={!!view.index} onClick={() => {
        if (view.index) closePanel(); else switchView({ index: true }, false)
      }}>Threads <ChevronDown /></button>
      <label className="orbit-find"><Search /><input ref={search} type="search" aria-label="Search the orbit" placeholder={picking ? "Find destination" : scoped ? "Find in thread" : "Find a star"} autoComplete="off" spellCheck={false}
        value={view.term ?? ""} onFocus={() => { if (!view.browse) switchView({ ...group, browse: true, term: view.term }, scoped) }}
        onChange={e => setView({ ...group, from: picking ? view.from : undefined, browse: true, term: e.currentTarget.value })}
        onKeyDown={e => {
          if (e.key === "Enter" && matches.length) { e.preventDefault(); choose(matches[0].id) }
          if (e.key === "ArrowDown") { e.preventDefault(); panel.current?.querySelector<HTMLButtonElement>(".orbit-row")?.focus() }
        }} /><kbd>/</kbd></label>
      <button type="button" className="ambient" aria-label="Ambient light trails"
        aria-pressed={lights && !reduced} disabled={reduced} onClick={() => setLights(x => !x)}
        title={reduced ? "Light trails are off for reduced motion" : "Ambient light trails · Decorative only"}>
        <Sparkles />
      </button>
      <div className="orbit-rate">
        <button type="button" aria-label={playing ? "Pause rotation" : "Resume rotation"} title={playing ? "Pause rotation" : "Resume rotation"}
          onClick={() => setPlaying(x => !x)}>{playing ? <Pause /> : <Play />}</button>
        <button type="button" title="Change rotation speed" aria-label={"Rotation speed " + speed + "×"} onClick={() => setSpeed(s => s === 1 ? 1.5 : s === 1.5 ? 2 : s === 2 ? .5 : 1)}>{speed}×</button>
      </div>
      <button type="button" className="orbit-reset" aria-label="Reset orbit" title="Reset orbit" onClick={reset}><RotateCcw /></button>
      {onClose && <button type="button" aria-label="Close orbit" title="Close orbit" onClick={onClose}><X /></button>}
    </header>
    {visible && <aside ref={panel} tabIndex={-1} className="orbit-panel" aria-label="Orbit selection">
      <div className="orbit-actions">
        {canReturn ? <button type="button" aria-label="Previous selection" onClick={() => setView(trail.current.pop() ?? {})}><ArrowLeft /> Back</button> : <span>Star map</span>}
        <button type="button" aria-label="Clear selection" onClick={closePanel}><X /></button>
      </div>
      {view.from && (!start || view.to && !destination) ? <p role="status">This star is no longer on the map.</p> : start && destination ? <div className="orbit-trace">
        <h2>{path ? ("Path · " + (path.length - 1) + (path.length === 2 ? " link" : " links")) : "No short path"}</h2>
        {(path ?? [start.id, destination.id]).map((id, i) => {
          const n = graph.nodes.get(id)!;
          const relation = i && path ? graph.byId.get(path[i - 1])?.find(e => e.id === id) : undefined;
          return <div key={id}>
            {relation && <div className="orbit-relation" title={relation.evidence?.join(" · ")}>{relation.label}</div>}
            {listRow(n)}
          </div>;
        })}
        {!path && <p className="orbit-empty">No recorded path within {TRACE_LIMIT} links.</p>}
      </div> : (view.index || directory) ? <><h2>{directory ? scope?.title : "Threads"}</h2>
        {directory && linked && <div className="orbit-grouping" role="group" aria-label="Group stars">
          <button type="button" aria-pressed={!byLink} onClick={() => { if (byLink) setView({ scope: view.scope }) }}>Type &amp; date</button>
          <button type="button" aria-pressed={byLink} onClick={() => { if (!byLink) setView({ scope: view.scope, linked: true }) }}>By connection</button>
        </div>}
        {directory && byLink && <h3>Notes and their direct links</h3>}
        {directory && !byLink && subjects.length > 0 && <>
          <h3>In titles</h3>
          <div className="orbit-subjects">{subjects.map(t =>
            <button key={t.label} type="button" onClick={() => switchView({ ...group, topic: t.label })}>
              {t.label}<small>{t.ids.size}</small>
            </button>)}</div>
          <h3>Groups</h3>
        </>}
        {graph.sections.map(s => <button type="button" className="orbit-row" key={s.id} onClick={() => openGroup(s.id)}>
          {s.linked && s.anchor && <Dot kind={graph.nodes.get(s.anchor)!.kind} />}
          <span>{s.title}</span><em>{totals.get(s.id)}</em><ChevronRight />
        </button>)}
        {directory && <button type="button" className="orbit-action" onClick={() => switchView({ ...group, browse: true })}>All {graph.nodes.size} stars <ChevronRight /></button>}
        {!!graph.omitted && <div className="orbit-stat">{graph.omitted} vault notes outside this snapshot</div>}
      </> : stateNode ? <>
        <div className="orbit-kind">
          <Dot kind={stateNode.kind} />{stateNode.category ?? orbitTypes[stateNode.kind]}
          {section && section.anchor !== stateNode.id && <button type="button" title={stateNode.membership === "linked" ? "Grouped by vault links" : "See this thread"} onClick={() => openGroup(section.id)}>{stateNode.membership === "linked" && "Linked · "}{section.title}<ChevronRight /></button>}
        </div>
        <h2>{stateNode.title}</h2>
        {stateNode.memory && <p className="orbit-memory">{stateNode.memory}</p>}
        {shortSource && !stateNode.category && <div className="orbit-source" title={origin}>{shortSource}</div>}
        {summary && <div className="orbit-stat" title={origin}>{summary}</div>}
        {stateNode.activity && <div className="orbit-stat" role="status">{stateNode.activity}</div>}
        {section && section.anchor === stateNode.id && <button className="orbit-action" type="button" onClick={() => openGroup(section.id)}>Explore thread · {totals.get(section.id)} <ChevronRight /></button>}
        {note && onQuote && stateNode.excerptRevision &&
          <SourceQuote key={stateNode.id + stateNode.excerptRevision} revision={stateNode.excerptRevision} read={onQuote} />}
        <div className="orbit-destinations">
          {note && onRead && <button className="orbit-action" type="button" onClick={() => void readNote(stateNode.id)}>Open note <ArrowUpRight /></button>}
          {stateNode.kind === "project" && onProject && <button className="orbit-action" type="button" onClick={() => onProject(stateNode.id)}>Open project <ArrowUpRight /></button>}
          {onInspect && <button className="orbit-action" type="button" onClick={() => onInspect(stateNode.id)}>View in star map <ArrowUpRight /></button>}
        </div>
        {readError && <div className="orbit-stat" role="status">{readError}</div>}
        <div className="orbit-link-heading"><h3>Connections · {connected?.length ?? 0}</h3>
          {!!connected?.length && <button type="button" className="orbit-action" onClick={() => switchView({ from: stateNode.id, browse: true })}>Trace to…</button>}
        </div>
        <div className="orbit-links">
          {connected?.slice(0, limit).map(row => listRow(graph.nodes.get(row.id)!, row.label, false, row.evidence))}
          {!connected?.length && <span className="orbit-empty">No recorded links.</span>}
        </div>
        {more(connected?.length ?? 0)}
      </> : view.focus ? <p role="status">This star is no longer on the map.</p> : <>
        {anchorNode ? <><h2>{anchorNode.title}</h2>
          <button type="button" className="orbit-action" onClick={() => choose(anchorNode.id)}>
            Inspect {orbitTypes[anchorNode.kind].toLowerCase()} <ChevronRight />
          </button>
          <h3>Direct links · {matches.length}</h3>
        </> : start ? <><div className="orbit-kind">Trace from</div><h2>{start.title}</h2></> : <h2>{filterName} · {matches.length}</h2>}
        {matches.slice(0, limit).map(n => {
          if (direct) {
            const relation = direct.get(n.id);
            return listRow(n, relation?.label, false, relation?.evidence);
          }
          const length = routes?.get(n.id)?.length;
          const hops = length ? length - 1 : 0;
          return listRow(n, hops ? hops + (hops === 1 ? " link" : " links") : undefined, !!view.term || n.kind === "file" || n.kind === "folder");
        })}
        {!matches.length && <span className="orbit-empty">No matching stars.</span>}
        {more(matches.length)}
      </>}
    </aside>}
    {tip && tipName && <div className="orbit-tip" style={{ left: Math.max(10, Math.min(tip.x + 17, innerWidth - 268)), top: Math.max(10, tip.y - 56) }}>
      {tipStar && <Dot kind={tipStar.kind} />}{tipName}
    </div>}
    <footer className="orbit-base">
      <nav aria-label="Filter stars">{kinds.filter(kind => totals.has(kind)).map(kind =>
        <button key={kind} type="button" aria-pressed={view.kind === kind} onClick={() => {
          if (view.kind === kind) { if (scoped) switchView(group); else closePanel() } else switchView({ ...group, kind }, scoped)
        }}><Dot kind={kind} />{plurals[kind]}</button>)}
      </nav>
      <div className="orbit-help" role="status">
        {latest && current && !failed && !warning && <button className="orbit-work" type="button"
          title={current.title} onClick={() => switchView({ focus: current.id })}>
          <Dot kind={current.kind} />{latest.status + " · " + current.title}<ChevronRight />
        </button>}
        {failed ? "Rendering unavailable. Browse Threads or search above." : warning || (!graph.nodes.size ? "No stars in this snapshot." : graph.nodes.size > STAR_LIMIT ?
          "Showing up to " + STAR_LIMIT + " stars · Search all " + graph.nodes.size :
          current ? null : picking ? "Pick a second star or search by name" : path ? "Select a step to inspect its source" : scoped ? "Choose a group or a star · Ω returns home" : stateNode ? "Select a connection to follow it · Ω returns home" : "Drag to rotate · Scroll to zoom · Select a star")}
      </div>
    </footer>
  </dialog>
}
