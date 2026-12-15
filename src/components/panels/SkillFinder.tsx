import {useEffect,useRef,useState,type ReactNode} from "react";
import {ChevronRight,Search,Sparkles} from "lucide-react";
import {invoke} from "@tauri-apps/api/core";
import {isTauriRuntime} from "../../services/launcher";
import type {SkillDescriptor} from "../../services/capabilities";
import {INTAKE_CHANGED} from "../../services/resourceIntake";

interface Hit {skillId:string;reason:string}
interface Props {
  skills?:SkillDescriptor[];
  inspect:(skill:SkillDescriptor|null)=>void;
  children:ReactNode;
}

/** Catalog filtering uses public descriptions only. Checking a request is
 * explicit, local, and uses the same native ranker as chat. */
export function SkillFinder({skills,inspect,children}:Props){
  const [text,setText]=useState("");
  const [group,setGroup]=useState("all");
  const [hits,setHits]=useState<Hit[]|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const current=useRef(0);
  const desktop=isTauriRuntime();
  useEffect(()=>{
    function invalidate(){current.current++;setBusy(false);setError("");setHits(null)}
    window.addEventListener(INTAKE_CHANGED,invalidate);
    return ()=>{current.current++;window.removeEventListener(INTAKE_CHANGED,invalidate)};
  },[]);
  function reset(){
    current.current++;setBusy(false);setError("");setHits(null);inspect(null);
  }
  async function check(){
    if(!desktop||busy||!text.trim())return;
    reset();
    const revision=current.current;
    setGroup("all");setBusy(true);
    try{
      const items=await invoke<Hit[]>("preview_resource_skill_matches",{task:text});
      if(current.current===revision)setHits(items);
    }catch(e){if(current.current===revision)setError(String(e))}
    finally{if(current.current===revision)setBusy(false)}
  }
  const terms=text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const all=skills??[];
  const filtered=hits?hits.flatMap(hit=>all.filter(s=>s.id===hit.skillId)):all.filter(s=>{
    if(group==="saved"&&!s.saved)return false;
    if(group==="program"&&s.savedKind!=="program")return false;
    if(group==="paused"&&s.suggestionsEnabled!==false)return false;
    const summary=[s.name,s.purpose,s.output].join(" ").toLowerCase();
    return terms.every(term=>summary.includes(term));
  }).sort((a,b)=>Number(!!b.saved)-Number(!!a.saved));
  const browsing=!terms.length&&!hits&&group==="all";
  const saved=all.some(s=>s.saved);
  return <>
    {saved&&<form className="skill-finder" onSubmit={e=>{e.preventDefault();void check()}}>
      <label><Search size={15} aria-hidden="true"/>
        <input type="search" aria-label="Find a skill" placeholder={desktop?"Find a skill or describe a task":"Find a name or output"} maxLength={4000}
          value={text} onChange={e=>{reset();setText(e.currentTarget.value)}}/>
      </label>
      <select aria-label="Show skills" value={group} onChange={e=>{reset();setGroup(e.target.value)}}>
        <option value="all">All skills</option><option value="saved">Saved</option>
        <option value="program">Programs</option><option value="paused">Paused</option>
      </select>
      {desktop&&<button disabled={!text.trim()||busy}>{busy?"Checking…":"Match task"}</button>}
      {error?<p role="alert">{error}</p>:<p role="status">
        {hits?(filtered.length?"Matches from your saved examples.":"No saved examples match."):
          browsing?(desktop?"Search names and outputs, or match a task against saved examples locally.":"Search names and outputs."):
          filtered.length?filtered.length+(filtered.length===1?" skill":" skills"):"No matching names or outputs."}
      </p>}
    </form>}
    <div hidden={!browsing}>{children}</div>
    <div className="armory-skill-list">{filtered.map((s,i)=>
      <button key={s.id} onClick={()=>inspect(s)}>
        <span className="skill-inscription">{String(i+1).padStart(2,"0")}</span>
        <Sparkles size={16}/><span><strong>{s.name}</strong>
          <small>{s.purpose}</small>
          {hits&&<small>{hits.find(h=>h.skillId===s.id)?.reason}</small>}
        </span><ChevronRight size={16}/>
      </button>)}
      {!skills&&<p>Skills unavailable.</p>}
    </div>
  </>;
}
