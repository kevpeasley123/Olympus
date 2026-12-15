import {chooseForChat} from "../../services/armoryNavigation";
import {RevisionControls} from "./RevisionControls";
import {WorkedExample} from "./OutputPreview";
import {invoke} from "@tauri-apps/api/core";
import {isTauriRuntime} from "../../services/launcher";
import {useEffect, useId, useState, useRef} from "react";
import {INTAKE_CHANGED, resourceSkill, setSkillProfile, type ResourceSkill, type SkillProfile} from "../../services/resourceIntake";

export const emptyProfile:SkillProfile={kind:"guidance",examples:"",source:"",enabled:true};

export function normalizedProfile(draft:SkillProfile):SkillProfile|undefined {
  const examples=draft.examples.trim().split(/\r?\n/).map(line=>line.trim()).filter(Boolean).join("\n");
  const source=draft.source.trim();
  if(!examples&&!source&&!draft.output&&draft.kind==="guidance")return undefined;
  if(!examples)throw Error("Add an example of a request where this would help.");
  if(draft.kind==="program"&&!source)throw Error("Add a link or a local reference so you can find the program again.");
  const except=draft.except?.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).join("\n")||undefined;
  return {...draft,examples,source,except};
}

interface Props {value:SkillProfile; onChange:(next:SkillProfile)=>void; disabled:boolean}
export function OutputChoice({value,onChange,disabled}:Props){
  if(value.kind==="program")return null;
  return <label className="armory-output">Preferred output
    <select aria-label="Preferred output" value={value.output??""} disabled={disabled}
      onChange={e=>onChange({...value,output:e.target.value==="scene"?"scene":e.target.value==="table"?"table":undefined})}>
      <option value="">Written answer</option>
      <option value="scene">3D explainer · WebM</option>
      <option value="table">Data table · CSV</option>
    </select>
    {value.output&&<small>Preview first, then choose whether to save.</small>}
  </label>;
}

export function EntryKind({value,onChange,disabled}:Props){
  const group=useId();
  return <fieldset className="armory-entry-kind" disabled={disabled}>
    <legend>What are you saving?</legend>
    {(["guidance","program"] as const).map(kind=><label key={kind}>
      <input type="radio" name={group} checked={value.kind===kind} onChange={()=>onChange({...value,kind,output:kind==="program"?undefined:value.output})}/>
      <span>{kind==="program"?"Program reference":"Skill instructions"}</span>
    </label>)}
  </fieldset>;
}

export function EntrySource({value,onChange,disabled}:Props){
  const program=value.kind==="program";
  return <label className="armory-source">Where did you find it?{!program&&" (optional)"}
      <input aria-label="Source reference" placeholder="Link, file name or author" value={value.source} disabled={disabled}
        onChange={e=>onChange({...value,source:e.target.value})}/>
      <small>For your reference only. Olympus won’t open this link or send it with the skill.</small>
    </label>;
}

export function Examples({value,onChange,disabled}:Props){
  const program=value.kind==="program";
  return <label>When would this help?
      <textarea aria-label="Example requests" value={value.examples} rows={2} disabled={disabled}
        placeholder={program?"Render a product animation":"Turn an explanation into a 3D video"}
        onChange={e=>onChange({...value,examples:e.target.value})}/>
      <small>One request per line, up to six. Use distinctive words you’d say in chat.</small>
    </label>;
}

interface TrialHit {skillId:string;name:string;reason:string;kind:SkillProfile["kind"]}

function TryRequest({entry,edit}:{entry:ResourceSkill;edit:(profile:SkillProfile)=>void}){
  const [request,setRequest]=useState("");
  const [hits,setHits]=useState<TrialHit[]|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const latest=useRef(0);
  const result=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(hits)result.current?.scrollIntoView({block:"nearest",behavior:"instant"});
  },[hits]);
  useEffect(()=>{
    function invalidate(){latest.current++;setBusy(false);setHits(null);setError("")}
    window.addEventListener(INTAKE_CHANGED,invalidate);
    return ()=>{latest.current++;window.removeEventListener(INTAKE_CHANGED,invalidate)};
  },[]);
  if(!isTauriRuntime())return null;
  async function check(){
    if(!request.trim()||busy)return;
    const revision=++latest.current;
    setBusy(true);setError("");setHits(null);
    try {
      const items=await invoke<TrialHit[]>("preview_resource_skill_matches",{task:request});
      if(latest.current===revision)setHits(items);
    }catch(e){if(latest.current===revision)setError(String(e))}
    finally{if(latest.current===revision)setBusy(false)}
  }
  function adjust(field:"examples"|"except"){
    if(!entry.profile)return;
    const lines=entry.profile[field]?.split("\n")??[];
    const wording=request.trim();
    if(!lines.includes(wording))lines.push(wording);
    edit({...entry.profile,[field]:lines.join("\n")});
  }
  const current=hits?.find(hit=>hit.skillId===entry.id);
  const others=hits?.filter(hit=>hit.skillId!==entry.id);
  return <form className="armory-trial" onSubmit={e=>{e.preventDefault();void check()}}>
    <label>Try a request
      <input aria-label="Try a request" maxLength={4000} value={request}
        placeholder="What would you ask Olympus?"
        onChange={e=>{latest.current++;setRequest(e.currentTarget.value);setBusy(false);setHits(null);setError("")}}/>
    </label>
    <button disabled={busy||!request.trim()}>{busy?"Checking…":"Check matches"}</button>
    <small>Checks saved examples locally. No chat, model call or tool run.</small>
    {error&&<p role="alert">{error}</p>}
    {hits&&<div ref={result} role="status">
      {current?<><p>Your request matches {entry.name}.</p><p>{current.reason}</p></>:<p>{hits.length?"This entry isn’t among the top matches.":"No example matches yet."}</p>}
      {!!others?.length&&<p>Other matches · {others.map(h=>h.name).join(", ")}</p>}
      <button type="button" onClick={()=>adjust(current?"except":"examples")}>
        {current?"Exclude wording":"Add as example"}
      </button>
    </div>}
  </form>;
}

export function SavedEntry({id,onChoose}:{id:string;onChoose:()=>void}){
  const [entry,setEntry]=useState<ResourceSkill|null>(null);
  const [draft,setDraft]=useState<SkillProfile|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let alive=true;
    void resourceSkill(id).then(value=>{if(alive)setEntry(value)}).catch(e=>{if(alive)setError(String(e))});
    return ()=>{alive=false};
  },[id]);
  useEffect(()=>{
    if(!entry)return;
    const detail=document.querySelector(".armory-dialog .armory-saved-entry")?.closest(".armory-item-detail");
    detail?.scrollIntoView({block:"start",behavior:"instant"});
  },[entry,draft!==null]);
  if(!entry)return <p role="status">{error||"Reading saved instructions…"}</p>;
  const profile=entry.profile;
  const program=profile?.kind==="program";
  async function save(){
    if(!entry||!draft||busy)return;
    setBusy(true);setError("");
    try{
      const next=normalizedProfile(draft);
      if(!next)throw Error("Add an example request, or cancel to keep this entry unchanged.");
      await setSkillProfile(id,entry.profile,next,entry.revision);
      setEntry({...entry,profile:next});setDraft(null);
    }catch(e){setError(String(e))}finally{setBusy(false)}
  }
  return <div className="armory-saved-entry">
    {draft?<div className="resource-form">
      <EntrySource value={draft} onChange={setDraft} disabled={busy}/>
      <OutputChoice value={draft} onChange={setDraft} disabled={busy}/>
      <Examples value={draft} onChange={setDraft} disabled={busy}/>
      <label>Skip these phrases
        <textarea aria-label="Skip these phrases" rows={2} disabled={busy} value={draft.except??""}
          placeholder="For example, file size" onChange={e=>setDraft({...draft,except:e.target.value})}/>
        <small>Up to six, one per line. These override a named skill. Remove private details before saving.</small>
      </label>
      {error&&<p role="alert">{error}</p>}
      <footer>
        <label className="armory-opt"><input type="checkbox" checked={draft.enabled} disabled={busy}
          onChange={e=>setDraft({...draft,enabled:e.target.checked})}/>Suggest in chat</label>
        <button disabled={busy} onClick={()=>{setDraft(null);setError("")}}>Cancel</button>
        <button disabled={busy} onClick={()=>void save()}>Save changes</button></footer>
    </div>:<>
      {program&&<p>Program reference · not connected. Olympus can help plan the work using your notes.</p>}
      {profile&&<>
        <h4>{profile.enabled?"Suggest in chat":"Suggestions paused"}</h4>
        {profile.examples.split("\n").map((example,i)=><p key={i}>{example}</p>)}
        {profile.except&&<><h4>Skip when your request includes</h4><p className="resource-guidance">{profile.except}</p></>}
        {profile.source&&<><h4>Source</h4><p>{profile.source}</p></>}
      </>}
      {profile?.enabled&&<button type="button" className="armory-edit" onClick={()=>{
        if(!chooseForChat({id:entry.id,revision:entry.revision??1,name:entry.name,program})){
          setError("Open a saved chat to use an Armory entry.");return;
        }
        onChoose();
        requestAnimationFrame(()=>window.dispatchEvent(new Event("olympus:focus-console")));
      }}>{program?"Plan in chat":"Use in chat"}</button>}
      {error&&<p role="alert">{error}</p>}
      <button className="armory-edit" onClick={()=>setDraft(profile??emptyProfile)}>{profile?"Edit suggestions":"Add example requests"}</button>
      {!program&&<WorkedExample instructions={entry.instructions} format={profile?.output}/>}
      {profile?.enabled&&<TryRequest entry={entry} edit={setDraft}/>}
      <details><summary>{program?"Program notes":"Instructions"}</summary><p className="resource-guidance">{entry.instructions}</p></details>
      <RevisionControls entry={entry} changed={setEntry}/>
    </>}
  </div>;
}
