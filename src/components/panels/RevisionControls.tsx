import {useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {Modal} from "../Modal";
import {isTauriRuntime} from "../../services/launcher";
import {INTAKE_CHANGED,MAX_SKILL_INSTRUCTION_BYTES,type ResourceSkill} from "../../services/resourceIntake";

const bytes=(s:string)=>new TextEncoder().encode(s).length;

export function RevisionControls({entry,changed}:{entry:ResourceSkill;changed:(next:ResourceSkill)=>void}){
  const [draft,setDraft]=useState<string|null>(null);
  const [mode,setMode]=useState<"edit"|"review"|"restore">("edit");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const program=entry.profile?.kind==="program";
  const revision=entry.revision??1;
  if(!isTauriRuntime())return null;
  const size=bytes(draft??"");
  const valid=!!draft?.trim()&&draft!==entry.instructions&&size<=MAX_SKILL_INSTRUCTION_BYTES;

  async function run(operation:()=>Promise<void>){
    if(busy)return;
    setBusy(true);setError("");
    try{await operation()}catch(e){setError(String(e))}finally{setBusy(false)}
  }
  function close(){if(!busy){setDraft(null);setError("")}}
  async function restore(){
    const text=await invoke<string>("previous_resource_skill_text",{id:entry.id,revision});
    setDraft(text);setMode("restore");
  }
  async function importFile(){
    const picked=await invoke<{token:string}|null>("pick_attachment_file");
    if(!picked)return;
    const text=await invoke<string>("extract_resource_text",{token:picked.token});
    if(bytes(text)>MAX_SKILL_INSTRUCTION_BYTES)throw Error("File exceeds 128 KiB. Paste a shorter excerpt.");
    setDraft(text);setMode("review");
  }
  async function commit(){
    if(!valid||mode==="edit")return;
    const next=await invoke<ResourceSkill>("revise_resource_skill",{expected:entry,text:draft});
    changed(next);setDraft(null);
    window.dispatchEvent(new Event(INTAKE_CHANGED));
  }
  return <>
    <div className="revision-actions">
      <span>Revision {revision}</span>
      <button className="armory-edit" disabled={busy} onClick={()=>{
        setError("");setMode("edit");setDraft(entry.instructions);
      }}>{program?"Edit program notes":"Edit instructions"}</button>
      {revision>1&&<button className="armory-edit" disabled={busy} onClick={()=>void run(restore)}>Review previous text</button>}
    </div>
    {draft===null&&error&&<p role="alert">{error}</p>}
    {draft!==null&&<Modal open title={entry.name} onClose={close} className="resource-dialog revision-dialog">
      <div className="resource-form">
        {mode==="edit"?<>
          <div className="resource-form__toolbar">
            <button disabled={busy} onClick={()=>void run(importFile)}>Replace draft from file</button>
            <small>{size.toLocaleString()} bytes · 128 KiB limit</small>
          </div>
          <label>Revised text
            <textarea aria-label="Revised text" rows={10} value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)}/>
          </label>
        </>:<div className="revision-comparison">
          <section><h4>Current · revision {revision}</h4><pre tabIndex={0}>{entry.instructions}</pre></section>
          <section><h4>{mode==="restore"?"Previous text":"Proposed text"} · {size.toLocaleString()} bytes</h4>
            <pre tabIndex={0}>{draft}</pre></section>
        </div>}
        <p className="resource-notice">Saving keeps one previous copy for undo. {entry.profile?"Suggestions pause until you enable them again in Edit suggestions.":"Revised text needs example requests to appear in chat."} The name and source stay the same.</p>
        {error&&<p role="alert">{error}</p>}
        {size>MAX_SKILL_INSTRUCTION_BYTES&&<p role="alert">Shorten the text to 128 KiB before reviewing.</p>}
        <footer>
          <button disabled={busy} onClick={close}>Cancel</button>
          {mode==="review"&&<button disabled={busy} onClick={()=>{setMode("edit");setError("")}}>Back to editing</button>}
          {mode==="edit"?<button disabled={!valid||busy} onClick={()=>setMode("review")}>Review revision</button>
           :<button disabled={!valid||busy} onClick={()=>void run(commit)}>{mode==="restore"?"Restore as new revision":"Save revision"}</button>}
        </footer>
      </div>
    </Modal>}
  </>;
}
