import {BookmarkPlus} from "lucide-react";
import {useState} from "react";
import {Modal} from "../Modal";
import {saveResourceSkill} from "../../services/resourceIntake";
import {emptyProfile, EntryKind, EntrySource, Examples, OutputChoice, normalizedProfile} from "./SavedEntry";
import "./resourceIntake.css";

/** Only rendered for a settled, ordinary reply in saved chat. No transcript
 * or example is copied into the skill draft unless the user selects it. */
export function KeepMethod({text}:{text:string}){
  const [open,setOpen]=useState(false);
  const [saved,setSaved]=useState("");
  return <>
    <button type="button" className="armory-keep" aria-haspopup="dialog"
      title={saved||"Save a reusable method or program from this reply"}
      onClick={()=>{setOpen(true);setSaved("")}}>
      <BookmarkPlus size={13} aria-hidden="true"/>Save to Armory
    </button>
    {saved&&<span className="armory-receipt" role="status">{saved}</span>}
    {open&&<MethodDialog text={text} close={name=>{
      setOpen(false);
      if(name)setSaved("Saved "+name+" in the Armory.");
    }}/>}
  </>;
}

function MethodDialog({text,close}:{text:string;close:(name?:string)=>void}){
  const [name,setName]=useState("");
  const [instructions,setInstructions]=useState("");
  const [selection,setSelection]=useState("");
  const [profile,setProfile]=useState(emptyProfile);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const program=profile.kind==="program";
  const valid=!!(name.trim()&&instructions.trim()&&profile.examples.trim()&&(!program||profile.source.trim()));

  async function save(){
    if(!valid||busy)return;
    setError("");setBusy(true);
    try{
      const saved=await saveResourceSkill(name,instructions,normalizedProfile(program?profile:{...profile,source:""}));
      close(saved.name);
    }catch(e){setError(String(e));setBusy(false)}
  }

  return <Modal open title="Save to Armory" onClose={()=>{if(!busy)close()}} className="resource-dialog method-dialog">
    <div className="resource-form method-form">
      <div className="method-source">
        <label>Working copy of the reply
          <textarea aria-label="Working copy of the reply" defaultValue={text} rows={8}
            onSelect={e=>{
              const t=e.currentTarget;
              setSelection(t.value.slice(t.selectionStart,t.selectionEnd).trim());
            }}/>
        </label>
        <button type="button" disabled={busy||!selection.trim()}
          onClick={()=>setInstructions(s=>s?s+"\n\n"+selection:selection)}>Use selected text</button>
        <p>Edits here leave your chat unchanged. Select just the method or describe it yourself. Remove names, private details and one-off instructions.</p>
      </div>
      <div className="method-fields">
        <EntryKind value={profile} onChange={setProfile} disabled={busy}/>
        <label>{program?"Program name":"Skill name"}
          <input value={name} maxLength={160} onChange={e=>setName(e.target.value)} disabled={busy}/>
        </label>
        {program&&<EntrySource value={profile} onChange={setProfile} disabled={busy}/>}
        <label>{program?"Program notes":"Reusable instructions"}
          <textarea aria-label={program?"Program notes":"Reusable instructions"} rows={4} value={instructions} disabled={busy}
            placeholder={program?"What could this program help you do?":"What should Olympus do next time?"}
            onChange={e=>setInstructions(e.target.value)}/>
        </label>
        <Examples value={profile} onChange={setProfile} disabled={busy}/>
        <OutputChoice value={profile} onChange={setProfile} disabled={busy}/>
        <small>{program?"Saved as a reference only. Nothing is installed or launched. ":""}Olympus can suggest this in saved chats. Sharing requires your approval each time.</small>
      </div>
      <footer>
        <button disabled={busy} onClick={()=>close()}>Cancel</button>
        {error&&<span className="resource-error" role="alert">{error}</span>}
        <button disabled={!valid||busy} onClick={()=>void save()}>{busy?"Saving…":program?"Save reference":"Save skill"}</button>
      </footer>
    </div>
  </Modal>;
}
