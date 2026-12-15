import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowUpRight, ChevronRight, FileText, Folder, Orbit, Search, Sparkles, X } from "lucide-react";
import {tints} from "../../services/orbitPalette";
import {orbitTypes, type OrbitGraph} from "../../services/orbitGraph";
import type { Artifact, ArtifactMap, ArtifactRecord } from "../../services/artifactStars";
import { PANTHEON_FIGURES } from "../../services/pantheonFigureState";
import { openProject } from "../../services/navigation";
import { openVaultNote } from "../../services/launcher";
import "./artifactNavigator.css";

const actions={cited:"Cited",read:"Read",edited:"Edited",failed:"Failed",unknown:"Unconfirmed",requested:"Requested"};
const names={folder:"Folder",project:"Project",file:"File",note:"Note"};
const agentName=(step:ArtifactRecord)=>PANTHEON_FIGURES.find(f=>f.agent===step.event.agent)?.name??step.event.agent;
const icon=(kind:Artifact["kind"])=>kind==="project"?Orbit:kind==="folder"?Folder:FileText;
const sourceName=(a:Artifact,map:ArtifactMap)=>{
 const project=a.projectId&&map.catalog.get("project:"+a.projectId);
 const tree=a.worktree&&map.catalog.get(a.worktree);
 return [project&&a.kind!=="project"&&project.label,tree&&tree.label,a.location].filter(Boolean).join("/").split("/").join(" / ");
};
export function actionLabel(step:ArtifactRecord){
 return step.state!=="requested"?actions[step.state]:step.event.tool==="Read"||step.event.kind==="tool_call"?"Read requested":"Edit requested";
}
interface Properties {
  map: ArtifactMap;
  graph: OrbitGraph;
  onCapability:(id:string)=>void;
  warning?: string;
  selected: string|null;
  onSelect:(id:string|null)=>void;
  onHighlight:(id:string|null)=>void;
}
export function ArtifactNavigator({map,graph,onCapability,warning,selected,onSelect,onHighlight}:Properties){
 const [OrbitView,setOrbit]=useState<typeof import("./CommandOrbit").default|null>(null);
 const [loading,setLoading]=useState(false);
 const [entry,setEntry]=useState<string>();
 function openOrbit(id?:string){setEntry(id);setOrbitError(false);setLoading(true)}
 const [orbitError,setOrbitError]=useState(false);
 useEffect(()=>{
   if(!loading)return;
   let current=true;
   void import("./CommandOrbit").then(({default:View})=>{
     if(current){setOrbit(()=>View);setLoading(false)}
   }).catch(()=>{if(current){setOrbitError(true);setLoading(false)}});
   return ()=>{current=false};
 },[loading]);
 const button=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
   const instrument=button.current?.closest(".command-instrument");
   const openHome=()=>openOrbit();
   instrument?.addEventListener("olympus:open-orbit",openHome);
   return ()=>instrument?.removeEventListener("olympus:open-orbit",openHome);
 },[]);
 const inspector=useRef<HTMLElement>(null);
 const [query,setQuery]=useState("");
 const [error,setError]=useState("");
 const [limit,setLimit]=useState(40);
 const [target,setTarget]=useState<Element|null>(null);
 const open=selected!==null;
 useLayoutEffect(()=>{
   if(!open)return;
   const deck=button.current?.closest(".mode-command")?.querySelector(".olympus-armory.activity-deck");
   const old=deck?.scrollTop;
   setTarget(deck??null);
   return ()=>{if(deck&&old!=null)deck.scrollTop=old};
 },[open]);
 useLayoutEffect(()=>{
   setError("");setQuery("");setLimit(40);onHighlight(null);
   const panel=inspector.current;
   if(!panel)return;
   panel.scrollTop=0;
   (panel.querySelector<HTMLInputElement>("input")??panel.querySelector<HTMLButtonElement>("button"))?.focus({preventScroll:true});
 },[selected,target,onHighlight]);
 function close(){onHighlight(null);onSelect(null);button.current?.focus({preventScroll:true});}
 useEffect(()=>{
   if(!open)return;
   const escape=(e:KeyboardEvent)=>{
     if(e.key==="Escape"&&!e.defaultPrevented&&!document.querySelector('[aria-modal="true"]')){
       e.preventDefault();e.stopPropagation();close();
     }
   };
   document.addEventListener("keydown",escape,true);
   return ()=>document.removeEventListener("keydown",escape,true);
 },[open,onSelect,onHighlight]);
 const focused=selected?map.catalog.get(selected):undefined;
 const star=selected?graph.nodes.get(selected):undefined;
 const capability=star&&["skill","tool","agent"].includes(star.kind)?star:undefined;
 const links=star?graph.byId.get(star.id)??[]:[];
 const related=links.filter(e=>e.label!=="Contains"&&e.label!=="Inside"&&e.label!=="Project note");
 const recent=selected?map.history.get(selected)??[]:[];
 const term=query.trim().toLowerCase();
 const choices=open&&!capability?map.assets.filter(a=>term?sourceName(a,map).toLowerCase().includes(term):focused?a.parent===focused.id:!a.parent):[];
 const active=[...map.active.values()].sort((a,b)=>b.event.id-a.event.id);
 const rows=(arr:Artifact[])=>arr.slice(0,limit).map(a=>{
   const Mark=icon(a.kind);
   return <button type="button" key={a.id} className="star-item" data-type={a.kind}
     aria-label={names[a.kind]+" "+sourceName(a,map)}
     onFocus={()=>onHighlight(a.id)} onBlur={()=>onHighlight(null)}
     onPointerEnter={()=>onHighlight(a.id)} onPointerLeave={()=>onHighlight(null)}
     onClick={()=>onSelect(a.id)}>
      <Mark style={{color:tints[graph.nodes.get(a.id)?.kind??a.kind]}} size={16}/><span>{a.label}{term&&<small>{sourceName(a,map)}</small>}</span><ChevronRight size={13}/>
    </button>
 });
 const drawer=open?<section className="star-inspector" aria-label="Star details" ref={inspector}>
   <header><button type="button" aria-label={selected?"Back to parent":"All stars"} disabled={!selected} onClick={()=>onSelect(focused?.parent??"")}><ArrowLeft size={16}/></button>
    <span>Star map</span><button type="button" aria-label="Close star map" onClick={close}><X size={16}/></button></header>
   {capability?<div className="star-file">
      <small>{orbitTypes[capability.kind]}</small>
      <h2>{capability.title}</h2>
      {capability.source&&<p>{capability.source}</p>}
      {capability.activity&&<p role="status">{capability.activity}</p>}
      {capability.status&&<p>{capability.status}</p>}
      <button type="button" className="star-action" aria-haspopup="dialog" onClick={()=>openOrbit(capability.id)}>
        <Orbit size={14}/> Connections · {links.length}
      </button>
      <button type="button" className="star-action" onClick={()=>{close();onCapability(capability.id)}}>
        Inspect {capability.kind}<ArrowUpRight size={14}/>
      </button>
    </div>:selected&&!focused?<p role="status">This item is no longer in the map.</p>:focused?<div className="star-file">
      <small>{focused.changedFiles!==undefined?"Linked worktree":star?.category??names[focused.kind]}{star?.recordedAt&&" · "+star.recordedAt}</small>
      <h2>{focused.label}</h2>
      {star?.memory&&<p>{star.memory}</p>}
      {star?.revised&&<p>{star.status?.split(" · ")[0]} · See the linked record</p>}
      <button type="button" className="star-action" aria-haspopup="dialog" onClick={()=>openOrbit(focused.id)}>
        <Orbit size={14}/> Connections · {links.length}
      </button>
      {map.conflicts.has(focused.id)&&<p role="status">Multiple runs requested edits to this file.</p>}
      {focused.kind!=="project"&&<p>{sourceName(focused,map)}</p>}
      {focused.changedFiles!==undefined&&<p>Last scan · {focused.changedFiles} uncommitted {focused.changedFiles===1?"path":"paths"}{focused.head&&" · "+focused.head}</p>}
      {focused.kind==="note"&&<button className="star-action" onClick={()=>void openVaultNote(focused.location).then(r=>setError(r==="unsupported"?"Open notes in the desktop app.":"")).catch(()=>setError("The note could not be opened."))}>Open note <ArrowUpRight size={14}/></button>}
      {focused.projectId&&<button className="star-action" onClick={()=>{close();openProject(focused.projectId!)}}>Open project <ArrowUpRight size={14}/></button>}
      {focused.noteId&&<button className="star-action" onClick={()=>onSelect(focused.noteId!)}>View project note</button>}
      {error&&<p role="status">{error}</p>}
    </div>:<>
      <h2>Explore stars</h2>
      <p>Find a project, a vault note or a file from recent work.</p>
      <div className="star-key" aria-label="Star colors">
        {(["project","folder","note","file","decision"] as const).map(kind=>
          <span key={kind}><i style={{background:tints[kind],color:tints[kind]}}/>{kind==="decision"?"Decision":names[kind]}</span>)}
      </div>
      <label><Search size={15}/><input type="search" aria-label="Find a star" placeholder="Find a file or folder" value={query} onChange={e=>{setLimit(40);setQuery(e.target.value)}}/></label>
    </>}
    {!!related.length&&<div className="star-links">
      <h3>Related</h3>
      {related.slice(0,4).map(link=>{
        const n=graph.nodes.get(link.id)!;
        return <button type="button" className="star-item" key={n.id}
          onPointerEnter={()=>onHighlight(n.id)} onPointerLeave={()=>onHighlight(null)}
          onFocus={()=>onHighlight(n.id)} onBlur={()=>onHighlight(null)}
          onClick={()=>{onHighlight(null);if(map.catalog.has(n.id))onSelect(n.id);else openOrbit(n.id)}}>
          <i style={{background:tints[n.kind],color:tints[n.kind]}}/><span>{n.title}</span>
          <em title={link.evidence?.join(" · ")}>{link.label}</em><ChevronRight size={13}/>
        </button>
      })}
      {related.length>4&&<button className="star-action" type="button" onClick={()=>openOrbit(star?.id)}>See all in Orbit <ArrowUpRight size={14}/></button>}
    </div>}
    {!!recent.length&&<div className="star-history"><h3>Recent activity</h3>{recent.slice(0,8).map(s=>
      <div key={s.event.id} data-state={s.state}><div className="star-history-what"><span>{agentName(s)} · {actionLabel(s)}</span>
      {s.asset.id!==selected&&<button onClick={()=>onSelect(s.asset.id)}>{s.asset.location}</button>}</div><time dateTime={s.event.createdAt} title={new Date(s.event.createdAt).toLocaleString()}>{new Date(s.event.createdAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</time></div>)}</div>}
    {!selected&&term&&<h3>Matches · {choices.length}</h3>}
    {!term&&!selected&&<><h3>Projects</h3>{rows(choices.filter(a=>a.kind==="project"))}<h3>Vault</h3></>}
    {focused&&choices.length>0&&<h3>On this map · {choices.length}</h3>}
    {rows(choices.filter(a=>term||a.kind!=="project"))}
    {choices.length>limit&&<button className="star-action" onClick={()=>setLimit(n=>n+40)}>Show more</button>}
    {term&&!choices.length&&<p>No matching stars.</p>}
    {focused&&!related.length&&!recent.length&&!choices.length&&<p>No file activity recorded here in the recent feed.</p>}
    {focused?.kind==="project"&&<p>Linked worktrees and observed files only.</p>}
 </section>:null;
 return <>
   <div className="star-launcher">
     <button type="button" ref={button} className="star-explore" aria-label="Explore stars" aria-expanded={open} onClick={()=>open?close():onSelect("")}><Sparkles size={14}/> Explore stars <ChevronRight size={13}/></button>
     <button type="button" className="star-orbit" aria-label="Open orbit" aria-haspopup="dialog"
       title="Open rotating map" aria-busy={loading} onClick={()=>loading?setLoading(false):openOrbit(star?.id)}>
       <Orbit size={14}/>{loading?"Loading…":"Orbit"}
     </button>
     {orbitError&&<span role="alert">Could not load orbit. Try again.</span>}
   </div>
   {OrbitView&&createPortal(<OrbitView graph={graph} warning={warning}
     initialId={entry} onClose={()=>setOrbit(null)}
     onRead={async id=>{
       const note=map.catalog.get(id);
       if(note?.kind!=="note")throw new Error("Source unavailable");
       return openVaultNote(note.location);
     }}
     onProject={id=>{
       const project=map.catalog.get(id);
       if(project?.kind==="project"&&project.projectId){
         setOrbit(null);onHighlight(null);onSelect(null);openProject(project.projectId);
       }
     }}
     onInspect={id=>{if(graph.nodes.has(id)){setOrbit(null);onSelect(id)}}}/>,document.body)}
   {active.length>0&&<div className="star-work" aria-label="Current artifacts">
     {active.slice(0,2).map(step=><button type="button" key={step.event.id} data-state={step.state}
       aria-label={agentName(step)+" · "+actions[step.state]+" · "+step.asset.location}
       title={sourceName(step.asset,map)}
       onClick={()=>onSelect(map.catalog.has(step.asset.id)?step.asset.id:"")}>
       <span>{agentName(step)}</span><ChevronRight size={13}/><b>{map.catalog.get(step.asset.id)?.label??step.asset.label}</b><em>{map.conflicts.has(step.asset.id)?"Multiple edit requests":actions[step.state]}</em>
     </button>)}
   </div>}
   {drawer&&target?createPortal(drawer,target):drawer}
 </>;
}
