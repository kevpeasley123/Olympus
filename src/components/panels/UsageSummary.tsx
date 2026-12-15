import {usageClient,type UsageClient} from "../../services/accountUsage";
import {openExternalLink} from "../../services/externalLink";
import {UsageManagement,type ManagementView} from "./UsageManagement";
import {handoffManagement,type ManagementDestination} from "../../services/managementNavigation";
import type {ManagementClient,ManagedService} from "../../services/usageManagement";
import { useEffect, useRef, useState } from "react";
import { siClaude, siElevenlabs } from "simple-icons";
import { createPortal } from "react-dom";
import { BarChart3, Maximize2, X, Layers, Link2, CodeXml, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { mergeUsageReading, expireUsageWindows, formatUsageMetric, formatUsagePercentage, unavailableUsage, snapshotFreshness, type UsageSnapshot, type UsageMetric } from "../../services/usage";
import "./UsageSummary.css";
const groups = [{ id: "models-subscriptions", label: "Models & subscriptions", Icon: Layers }, { id: "apis-services", label: "APIs & services", Icon: Link2 }] as const;
const colors: Record<string, string> = { Codex: "blue", Claude: "orange", ChatGPT: "teal", ElevenLabs: "violet" };
function valid(m: UsageMetric | null | undefined) { return !!m && Number.isFinite(m.value) && m.value >= 0 && !!m.unit.trim() && !!m.period.trim(); }
function percent(s: UsageSnapshot) { const m = s.windows.find(w => valid(w.remaining) && w.remaining?.unit === "%" && w.remaining.value <= 100)?.remaining; return m?.value ?? null; }
function amount(m: UsageMetric | null) { if (!valid(m))
    return "—"; return m!.unit === "USD" ? new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(m!.value) : `${m!.value.toLocaleString()} ${m!.unit}`; }
function state(s: UsageSnapshot) { return s.status ?? (s.observedAt ? "ready" : "disconnected"); }
const statuses = { disconnected: "No reading yet", unsupported: "Not supported", loading: "Checking", failed: "Check failed", ready: "No reading" };
function Brand({ name }: {
    name: string;
}) {
    const icon = name === "Claude" ? siClaude : name === "ElevenLabs" ? siElevenlabs : null;
    return <span className="usage-brand" aria-hidden="true">{icon ? <svg viewBox="0 0 24 24" fill="currentColor"><path d={icon.path}/></svg> : <CodeXml />}</span>;
}
function Meter({ s, ring = false }: {
    s: UsageSnapshot;
    ring?: boolean;
}) { const p = percent(s); return p === null ? <div className={ring ? "usage-ring-unknown" : "usage-unknown"}><span>—</span></div> : ring ? <div className="usage-ring" role="progressbar" aria-label={`${s.provider} remaining`} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="51"/><circle className="usage-ring__fill" cx="60" cy="60" r="51" pathLength="100" strokeDasharray={`${p} 100`}/></svg><div><strong>{formatUsagePercentage(p)}<small>%</small></strong><span>REMAINING</span></div></div> : <div className="usage-summary__track" role="progressbar" aria-label={`${s.provider} remaining`} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${p}%` }}/></div>; }
function UsageRail({label,rows,now}:{label:string;rows:UsageSnapshot[];now:number}) {
    const track=useRef<HTMLDivElement>(null);
    const [position,setPosition]=useState({start:0,end:0,total:0});
    useEffect(()=>{
        const el=track.current;if(!el)return;
        const measure=()=>setPosition({start:el.scrollLeft,end:el.scrollLeft+el.clientWidth,total:el.scrollWidth});
        const observer=new ResizeObserver(measure);observer.observe(el);el.addEventListener("scroll",measure,{passive:true});measure();
        return ()=>{observer.disconnect();el.removeEventListener("scroll",measure)};
    },[rows.length]);
    const overflow=position.total>position.end-position.start+2;
    const move=(direction:number)=>track.current?.scrollBy({left:direction*track.current.clientWidth,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
    return <section className="usage-rail" aria-label={label} data-overflow={overflow}>
      <h3>{label}</h3><div className="usage-rail__body">
      <button aria-label={`Previous ${label.toLowerCase()}`} disabled={position.start<2} onClick={()=>move(-1)}><ChevronLeft/></button>
      <div ref={track} className="usage-rail__items" tabIndex={0} aria-label={`${label} service tiles`}>
      {rows.map(s=><article className={`usage-tile usage-color-${colors[s.provider]??"teal"}`} key={s.provider} title={`${s.provider} · ${s.evidence==="historical"?"Historical snapshot · ":""}${snapshotFreshness(s,now)} · ${s.source} · ${s.observedAt??statuses[state(s)]}`}>
        <Brand name={s.provider}/><span className="usage-row__name">{s.provider}</span>
        <div className="usage-tile__reading"><Meter s={s}/><strong>{s.capabilityCategory==="apis-services"&&valid(s.balance)?amount(s.balance):percent(s)!==null?`${formatUsagePercentage(percent(s))}%`:amount(s.balance)}</strong>{(percent(s)!==null||valid(s.balance))&&<span className="usage-tile__unit">left</span>}</div>
        {state(s)==="failed"&&<small>Check failed · last known</small>}
      </article>)}
      </div><button aria-label={`Next ${label.toLowerCase()}`} disabled={position.end>=position.total-2} onClick={()=>move(1)}><ChevronRight/></button>
      </div><span className="usage-rail__count" aria-live="polite">{overflow?`${position.end>=position.total-2?Math.ceil(position.total/Math.max(1,position.end-position.start)):Math.floor(position.start/Math.max(1,position.end-position.start))+1} / ${Math.ceil(position.total/Math.max(1,position.end-position.start))}`:`${rows.length} ${rows.length===1?"service":"services"}`}</span>
    </section>;
}
/** With autoRefresh the app reads on open and every ten minutes; otherwise only on Refresh. Credentials stay in Rust. */
export function UsageSummary({ snapshots: suppliedSnapshots, previewLabel, managementApi, telemetryApi = usageClient, layout = "widget", autoRefresh = false, active = true }: {
    active?: boolean;
    layout?: "widget" | "dock";
    autoRefresh?: boolean;
    snapshots?: UsageSnapshot[];
    telemetryApi?: UsageClient;
    previewLabel?: string;
    managementApi?:ManagementClient;
}) {
    const [liveSnapshots,setLiveSnapshots]=useState(unavailableUsage);
    const [now, setNow] = useState(Date.now);
    const snapshots=(suppliedSnapshots??liveSnapshots).map(s=>expireUsageWindows(s,now));
    useEffect(()=>{
      const resets=(suppliedSnapshots??liveSnapshots).filter(s=>s.provider==="Claude"&&s.source==="Claude Code statusline (passive local)").flatMap(s=>s.windows.map(w=>Date.parse(w.resetsAt??""))).filter(t=>Number.isFinite(t)&&t>now);
      if(!resets.length)return;
      const timer=window.setTimeout(()=>setNow(Date.now()),Math.min(Math.min(...resets)-now+1,2147483647));
      return ()=>window.clearTimeout(timer);
    },[suppliedSnapshots,liveSnapshots,now]);
    const [refreshing,setRefreshing]=useState(false);
    const busy=useRef(false);
    const lastRead = useRef({full:0,claude:0});
    async function refresh(only?:string){
      if(!active || busy.current || suppliedSnapshots || !telemetryApi.available)return;
      const tick = Date.now();
      if(!only) lastRead.current.full = tick;
      lastRead.current.claude = tick;
      // A single-provider read is the quiet background one: no spinner, no "Checking".
      busy.current=true;if(!only)setRefreshing(true);
      const targets=unavailableUsage.filter(s=>!only||s.provider===only);
      if(!only)setLiveSnapshots(rows=>rows.map(s=>({...s,status:"loading"})));
      try {await Promise.all(targets.map(async base=>{
        let next:UsageSnapshot;
        try {next=await telemetryApi.read(base.provider);}
        catch {next={...base,status:"failed",detail:"Account check failed. Try Refresh again."};}
        setLiveSnapshots(rows=>rows.map(previous=>previous.provider===base.provider?mergeUsageReading(previous,next):previous));
      }));} finally {busy.current=false;if(!only)setRefreshing(false);setNow(Date.now());}
    }
    // None of the readers starts a model turn: Codex asks its app-server, Claude reads a local file, ElevenLabs reads the subscription.
    useEffect(()=>{
      if(!active || !autoRefresh || suppliedSnapshots || !telemetryApi.available)return;
      // Returning to Command reuses the last reading and in-flight work.
      // A full refresh includes Claude. Never schedule a second read alongside it.
      let timer: number | undefined;
      function check() {
        window.clearTimeout(timer);
        if (document.visibilityState === "hidden") return;
        const now = Date.now();
        if(now - lastRead.current.full >= 600000) void refresh();
        else if(now - lastRead.current.claude >= 60000) void refresh("Claude");
        const next = Math.min(lastRead.current.full + 600000,lastRead.current.claude + 60000);
        timer = window.setTimeout(check,Math.max(1000,next - now));
      }
      check();
      document.addEventListener("visibilitychange",check);
      return ()=>{window.clearTimeout(timer);document.removeEventListener("visibilitychange",check);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
    },[active,autoRefresh,suppliedSnapshots,telemetryApi]);
    const [management,setManagement]=useState<ManagementView|null>(null);
    const [readings,setReadings]=useState<Partial<Record<ManagedService,string>>>({});
    const [selection,setSelection]=useState<string|null>(null);
    const returnManager=useRef<ManagementView|null>(null);
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
      if (!active) { setOpen(false); return; }
      setNow(Date.now());
      const t = window.setInterval(() => setNow(Date.now()), 60000);
      return () => clearInterval(t);
    }, [active]);
    useEffect(() => { if (!open)
        return; const d = dialog.current; d?.showModal(); return () => { d?.close(); trigger.current?.focus(); }; }, [open]);
    useEffect(()=>{if(!open)return;requestAnimationFrame(()=>{if(management)dialog.current?.querySelector<HTMLElement>('.usage-management h2')?.focus();else if(returnManager.current){dialog.current?.querySelector<HTMLButtonElement>(`[data-manage="${returnManager.current}"]`)?.focus();returnManager.current=null;}});},[management,selection,open]);
    if (!active) return null;
    function leaveManagement(){returnManager.current=management;setManagement(null);setSelection(null);}
    function handoff(target:ManagementDestination){setOpen(false);window.setTimeout(()=>handoffManagement({target,returnToUsage:()=>setOpen(true)}),0);}
    return <><section className={`usage-summary${layout==="dock"?" usage-summary--dock":""}`} aria-label="Usage and limits"><header className="usage-summary__heading"><h3><BarChart3 />Usage</h3><button aria-label="Refresh usage" disabled={refreshing||!!suppliedSnapshots||!telemetryApi.available} onClick={()=>void refresh()}>{layout==="dock"?<RefreshCw aria-hidden="true"/>:refreshing?"Checking":"Refresh"}</button><button ref={trigger} onClick={() => setOpen(true)} aria-label="Expand usage"><Maximize2 /></button></header><div className="usage-summary__body">{layout==="dock"?groups.map(g=><UsageRail key={g.id} label={g.label} rows={snapshots.filter(s=>s.capabilityCategory===g.id)} now={now}/>):groups.map(g => <section className="usage-summary__group" key={g.id} aria-label={g.label}><h3>{g.label}</h3>{snapshots.filter(s => s.capabilityCategory === g.id).map(s => <div className={`usage-row usage-color-${colors[s.provider] ?? "teal"}`} key={s.provider}><Brand name={s.provider}/><span className="usage-row__name">{s.provider}</span><Meter s={s}/><strong title={percent(s) !== null ? `${s.windows.find(w => valid(w.remaining) && w.remaining?.unit === "%" && w.remaining.value <= 100)?.label} remaining · ${snapshotFreshness(s, now)}` : statuses[state(s)]}>{percent(s) !== null ? `${formatUsagePercentage(percent(s))}%` : amount(s.balance)}</strong></div>)}</section>)}</div><footer>{snapshots.some(s => state(s) === "failed") ? "Check failed / last known readings are stale" : snapshots.some(s => state(s) === "loading") ? "Checking account telemetry" : snapshots.every(s => state(s) === "unsupported") ? "Account telemetry not supported" : snapshots.every(s => !s.observedAt) ? "" : snapshots.some(s => s.evidence === "historical") ? "Historical snapshot / Stale / Remaining" : snapshots.some(s => snapshotFreshness(s, now) === "Stale") ? "Stale snapshot / Remaining" : "Account snapshots / Remaining"}</footer></section>{open && createPortal(<dialog ref={dialog} className="usage-dialog" aria-modal="true" aria-labelledby="usage-title" onCancel={() => setOpen(false)} onKeyDown={e => { if (e.key === "Tab") {
        const controls = dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, select, textarea, summary, [tabindex="0"]');
        if (!controls?.length)
            return;
        const first = controls[0], last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        }
        else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    } }} onClick={e => { if (e.target === e.currentTarget)
        setOpen(false); }}><div className="usage-expanded"><header className="usage-expanded__heading"><div><h2 id="usage-title"><BarChart3 />Usage &amp; credits</h2><p>{previewLabel ?? "Models, subscriptions and service balances."}</p></div><button disabled={refreshing||!!suppliedSnapshots||!telemetryApi.available} onClick={()=>void refresh()}>{refreshing?"Checking":"Refresh"}</button><button autoFocus aria-label="Close usage" onClick={() => setOpen(false)}><X /></button></header>{management?<UsageManagement readings={readings} onReading={(id,value)=>setReadings(s=>({...s,[id]:value}))} view={management} selection={selection} onSelect={setSelection} onBack={leaveManagement} onHandoff={handoff} client={managementApi}/>:groups.map(g => <section className="usage-expanded__group" key={g.id}><div className="usage-group-heading"><h3><g.Icon />{g.label}</h3><button data-manage={g.id==="models-subscriptions"?"subscriptions":"apis"} onClick={()=>{setSelection(null);setManagement(g.id==="models-subscriptions"?"subscriptions":"apis")}}>Manage {g.id==="models-subscriptions"?"subscriptions":"APIs"}</button></div><p>{g.id === "models-subscriptions" ? "Your model and plan allowances" : "Your API balances and service usage"}</p><div className="usage-cards">{snapshots.filter(s => s.capabilityCategory === g.id).map(s => <article className={`usage-card usage-color-${colors[s.provider] ?? "teal"}`} data-empty={!s.observedAt && !s.windows.length && !valid(s.balance)} key={s.provider}><header><Brand name={s.provider}/><h4>{s.provider}</h4><span className="usage-state">{state(s) === "failed" ? "Check failed" : state(s) === "loading" ? "Checking" : s.evidence === "historical" ? "Historical · stale" : s.observedAt ? snapshotFreshness(s, now) : statuses[state(s)]}</span></header>{s.capabilityCategory === "models-subscriptions" ? <div className="usage-card__main"><Meter s={s} ring/><div className="usage-card__window">{s.windows.map(w => <p key={w.label}><strong>{w.label}</strong><span>{valid(w.remaining) ? formatUsageMetric(w.remaining) : "No reading"}</span>{w.resetsAt && Number.isFinite(Date.parse(w.resetsAt)) && <small>Resets {new Date(w.resetsAt).toLocaleString()}</small>}</p>)}{!s.windows.length && <p>No allowance reading</p>}</div></div> : <div className="usage-card__balance"><strong>{amount(s.balance)}</strong><span>{valid(s.balance) ? s.balance!.period : "No balance reading"}</span>{percent(s) !== null && <Meter s={s}/>}</div>}{valid(s.balance) && s.capabilityCategory === "models-subscriptions" && <div className="usage-detail"><span>Balance</span><strong>{amount(s.balance)}</strong></div>}{s.detail && <p className="usage-connection-detail" role="status">{s.detail}</p>}{s.provider === "Claude" && <a href="https://claude.ai/settings/usage" onClick={e=>openExternalLink(e,"https://claude.ai/settings/usage")}>View Claude account usage</a>}{s.consumption && <div className="usage-detail"><span>Consumption</span><strong>{formatUsageMetric(s.consumption)}</strong></div>}{s.capabilityCategory === "apis-services" && s.windows.map(w=><p key={w.label}>{w.label}{w.resetsAt && <> · Resets {new Date(w.resetsAt).toLocaleString()}</>}</p>)}{s.ytdConsumption && <div className="usage-detail"><span>YTD consumption</span><strong>{formatUsageMetric(s.ytdConsumption)}</strong></div>}{s.ytdSpend && <div className="usage-detail"><span>YTD spend</span><strong>{formatUsageMetric(s.ytdSpend)}</strong></div>}{s.observedAt && <footer><span>{s.scope} · {s.source}</span>{s.observedAt && <time>{new Date(s.observedAt).toLocaleString()}</time>}{state(s) === "failed" && s.observedAt && <span>Check failed · showing last known reading</span>}</footer>}</article>)}</div></section>)}<footer className="usage-expanded__note">Account telemetry is separate from subscription sign-in and voice-session receipts. Refresh checks supported providers using credentials already saved on this device. No generation is requested.</footer></div></dialog>, document.body)}</>;
}
