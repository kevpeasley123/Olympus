import { useEffect, useRef, useState } from "react";
import { briefingRunId, describeSource, loadBriefDetails, type BriefItem, type BriefOutput, type SourceRef } from "../../services/skillRuns";

const labels: Record<string,string> = {
  read_vault_note:"Vault note", read_mail_thread:"Gmail thread", search_mail:"Mail search",
  recent_activity:"Recent activity", recall_memory:"Saved context", list_projects:"Projects",
  search_vault:"Vault search", read_project:"Project record",
};

function ReferenceRow({ source }: { source: SourceRef }) {
  const label = Object.prototype.hasOwnProperty.call(labels, source.tool) ? labels[source.tool] : "Source";
  const name = source.tool === "read_vault_note"
    ? source.reference.split(/[\\/]/).pop()?.replace(/\.md$/i,"")
    : source.reference;
  const threadId = source.tool === "read_mail_thread" && /^[a-z0-9_-]+$/i.test(source.reference.trim());
  const readable = !threadId && name && name.length <= 90 && !/\b(?:[a-f0-9]{10,}|\d{6,})\b|https?:\/\//i.test(name);
  const paged = source.verified === true && source.paged === true;
  return <details className="brief-source-row">
    <summary>{label}{readable && ` · ${name}`}{source.verified === false && " · Unconfirmed"}{paged && " · Read in sections"}</summary>
    {paged && <p>Olympus opened part of this source. It may have missed details in other sections.</p>}
    <p>{describeSource(source)}</p>
  </details>;
}

function SourceCaution({ item }: { item: BriefItem }) {
  const count = item.sources.filter(source => source.verified === false).length;
  return count ? <p className="brief-source-warning">{count === 1 ? "One source could not be confirmed." : `${count} sources could not be confirmed.`}</p> : null;
}

export interface ReadingItem { item: BriefItem; coverage: string; messageId: string }
export function BriefingReference({ selection, onClose }: { selection: ReadingItem; onClose: () => void }) {
  const { item, coverage } = selection;
  return <aside className="briefing-reference" aria-label="Brief item for reference">
    <header><span>For reference only</span><button type="button" className="ghost-action" onClick={onClose}>Unpin</button></header>
    <div className="briefing-reference-body" tabIndex={0} aria-label="Saved reasoning">
    <strong>{item.headline}</strong>
    <SourceCaution item={item} />
    <p className="console-briefing-suggestion">{item.recommendation || item.why}</p>
    <details><summary>Reasoning and sources</summary>
      {item.recommendation && <p>{item.why}</p>}
      {item.sources.map((source, index) => <ReferenceRow key={index} source={source}/>)}
      <p>{coverage}</p>
    </details>
    </div>
  </aside>;
}

/** Written context stays tied to this bubble, and is fetched only on expansion. */
export function BriefingDetails({ messageId, spoken, onPin }: { messageId: string; spoken: string; onPin?: (value: ReadingItem) => void }) {
  const [state,setState] = useState<{ status: "idle" | "loading" | "ready" | "unavailable"; output?: BriefOutput }>({status:"idle"});
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const load=async(retry=false)=>{
    if(state.status!=="idle"&&!retry)return;
    setState({status:"loading"});
    try {
      const output=await loadBriefDetails(messageId,spoken);
      if(alive.current)setState(output?{status:"ready",output}:{status:"unavailable"});
    } catch { if(alive.current)setState({status:"unavailable"}); }
  };
  if(!briefingRunId(messageId))return null;
  return <details className="section-copy console-briefing-details" onToggle={event=>{if(event.currentTarget.open)void load();}}>
    <summary>Details and suggestions</summary>
    {state.status==="loading"&&<p role="status">Loading saved details…</p>}
    {state.status==="unavailable"&&<><p>Details are unavailable for this saved brief.</p><button type="button" className="ghost-action" onClick={()=>void load(true)}>Reload details</button></>}
    {state.output&&<>
      <ul>{state.output.items.map((item,index)=><li key={index}>
        <strong>{item.headline}</strong><SourceCaution item={item}/><p>{item.why}</p>
        {item.recommendation&&<p className="console-briefing-suggestion">{item.recommendation}</p>}
        {onPin && <button type="button" className="ghost-action" title="Keep this item visible without adding it to your message"
          onClick={event => {
            const panel = event.currentTarget.closest("details");
            if (panel) panel.open = false;
            onPin({ item, coverage: state.output!.coverage, messageId });
            document.getElementById("olympus-console-input")?.focus();
          }}>Keep in view</button>}
      </li>)}</ul>
      <details><summary>Sources and coverage</summary><p>{state.output.coverage}</p>
        <ul>{state.output.items.map((item,index)=><li key={index}><strong>{item.headline}</strong>
          {item.sources.map((source,n)=><ReferenceRow key={n} source={source}/>)}
        </li>)}</ul>
      </details>
    </>}
  </details>;
}
