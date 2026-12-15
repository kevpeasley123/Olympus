import { invoke } from "@tauri-apps/api/core";
import { FilePlus2, Plus, Upload, X, FileText } from "lucide-react";
import { useEffect,useRef,useState,useMemo } from "react";
import {appendReference,applySkillHint,readSkillFile} from "../../services/skillFile";
import { Modal } from "../Modal";
import { usePantheon } from "../../hooks/usePantheon";
import { isTauriRuntime } from "../../services/launcher";
import { openResearchEntry } from "../../services/navigation";
import {WorkedExample} from "./OutputPreview";
import { EntryKind, EntrySource, Examples, OutputChoice, emptyProfile, normalizedProfile } from "./SavedEntry";
import { INTAKE_CHANGED,outlineResource,resourceBody,resourceSkill,resourceSkillIndex,saveResourceSkill,saveResource,previewResources,type ResourceSkill,type ResourceOutline,type SavedResource } from "../../services/resourceIntake";
import "./resourceIntake.css";
let profileDraft=emptyProfile;
let sessionDraft:{title:string;source:string;url:string;notes:string;skillName:string;instructions:string;skillId:string;outline:ResourceOutline|null;attachment:{token:string;name:string;saved:string|null}|null}={title:"",source:"",url:"",notes:"",skillName:"",instructions:"",skillId:"",outline:null,attachment:null};
export function ResourceIntake(){
 const desktop=isTauriRuntime(),library=usePantheon();
 const [mode,setMode]=useState<"resource"|"skill"|"saved"|null>(null),[title,setTitle]=useState(sessionDraft.title),[source,setSource]=useState(sessionDraft.source),[url,setUrl]=useState(sessionDraft.url),[notes,setNotes]=useState(sessionDraft.notes);
 const [skillName,setSkillName]=useState(sessionDraft.skillName),[instructions,setInstructions]=useState(sessionDraft.instructions),[skills,setSkills]=useState<Pick<ResourceSkill,"id"|"name">[]>([]),[skillId,setSkillId]=useState(sessionDraft.skillId);
 const [profile,setProfile]=useState(profileDraft);
 const [review,setReview]=useState<ResourceSkill|null>(null);
 const [reference,setReference]=useState<{name:string;text:string;combined:string}|null>(null);
 const referencePanel=useRef<HTMLElement>(null);
 useEffect(()=>{
   if(reference&&mode==="skill")referencePanel.current?.scrollIntoView({block:"nearest",behavior:"instant"});
 },[reference,mode]);
 function importGuide(name:string,text:string){
   if(instructions.trim()){
     const combined=appendReference(instructions,name,text);
     setReference({name,text,combined});
     return;
   }
   setInstructions(text);
   if(!skillName)setSkillName(name.replace(/\.[^.]+$/,""));
 }
 const program=profile.kind==="program";
 const fileHint=useMemo(()=>mode==="skill"&&!program?readSkillFile(instructions):null,[mode,program,instructions]);
 const suggested=fileHint&&applySkillHint(fileHint,skillName,profile.examples);
 const canCopy=suggested&&(suggested.name!==skillName||suggested.examples!==profile.examples);
 const nameLabel=mode==="skill"?(program?"Program name":"Skill name"):"Title";
 useEffect(()=>{profileDraft=profile},[profile]);
 const [outline,setOutline]=useState<ResourceOutline|null>(sessionDraft.outline),[error,setError]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [attachment,setAttachment]=useState<{token:string;name:string;saved:string|null}|null>(sessionDraft.attachment),[preview,setPreview]=useState<SavedResource[]>(previewResources),[selected,setSelected]=useState<SavedResource|null>(null);
 const file=useRef<HTMLInputElement>(null),outlineView=useRef<HTMLElement>(null);
 useEffect(()=>{if(outline)outlineView.current?.scrollIntoView({block:"start",behavior:"instant"})},[outline]);
 useEffect(()=>{sessionDraft={title,source,url,notes,skillName,instructions,skillId,outline,attachment}},[title,source,url,notes,skillName,instructions,skillId,outline,attachment]);
 useEffect(()=>{
   if(mode!=="resource")return;
   let alive=true,revision=0;
   const read=()=>{
     const current=++revision;
     void resourceSkillIndex().then(s=>{if(alive&&current===revision)setSkills(s)})
       .catch(e=>{if(alive)setError(String(e))});
   };
   read();window.addEventListener(INTAKE_CHANGED,read);
   return()=>{alive=false;window.removeEventListener(INTAKE_CHANGED,read)};
 },[mode]);
 useEffect(()=>{
   if(mode!=="resource"||!skillId){setReview(null);return}
   let alive=true;
   void resourceSkill(skillId).then(s=>{
     if(s.profile?.kind==="program")throw Error("A program reference cannot be used as review guidance.");
     if(alive)setReview(s);
   }).catch(e=>{if(alive){setError(String(e));setSkillId("")}});
   return ()=>{alive=false};
 },[mode,skillId]);
 const recent=desktop?library.entries.filter(e=>e.tags.includes("resource-capture")).slice(0,3).map(e=>({id:e.id,title:e.title,body:e.body,sourceFile:e.sourceFile,createdAt:e.fileModifiedAt})):preview.slice(0,3);
 function open(next:"resource"|"skill"){setMode(next);setError("");setNotice("")}
 async function choose(){setError("");if(!desktop){file.current?.click();return}setBusy(true);try{const picked=await invoke<{token:string;fileName:string}|null>("pick_attachment_file");if(!picked)return;const text=await invoke<string>("extract_resource_text",{token:picked.token});if(mode==="skill"){importGuide(picked.fileName,text)}else{setSource(text);setOutline(null);setAttachment({token:picked.token,name:picked.fileName,saved:null});if(!title)setTitle(picked.fileName.replace(/\.[^.]+$/,""))}}catch(e){setError(String(e))}finally{setBusy(false)}}
 async function readFile(f:File|undefined){if(!f)return;setError("");try{if(!/\.(md|txt)$/i.test(f.name))throw Error("Browser preview supports Markdown and text; use desktop for PDF.");if(f.size>180000)throw Error("Use a file smaller than 180 KB.");const text=await f.text();if(mode==="skill"){importGuide(f.name,text)}else{setSource(text);setOutline(null);setAttachment(null);if(!title)setTitle(f.name.replace(/\.[^.]+$/,""))}}catch(e){setError(String(e))}}
 async function save(){if(busy||(mode==="skill"&&reference))return;setBusy(true);setError("");try{if(mode==="skill"){const savedProfile=normalizedProfile(profile);const s=await saveResourceSkill(skillName,instructions,savedProfile);if(!savedProfile)setSkillId(s.id);setProfile(emptyProfile);setSkillName("");setInstructions("");setNotice(savedProfile?`Saved ${s.name} · Olympus will ask before sharing ${program?"your notes":"these instructions"}.`:`Added ${s.name}`);setMode(null);return}if(!outline||!title.trim())throw Error("Add a title and build the outline first.");if(skillId&&review?.id!==skillId)throw Error("Wait for the selected guidance to load.");if(url&&!/^https?:\/\//i.test(url))throw Error("Source URL must start with https:// or http://.");let path=attachment?.saved??null;if(attachment&&!path){path=await invoke<string>("save_attachment_to_vault",{token:attachment.token});setAttachment({...attachment,saved:path})}await saveResource(title.trim(),resourceBody(source,outline,skillId&&review?.id===skillId?review:undefined,notes),url,path);if(desktop)await library.refresh();else setPreview(previewResources());setTitle("");setSource("");setUrl("");setNotes("");setOutline(null);setAttachment(null);setNotice("Resource saved to the library");setMode(null)}catch(e){setError(String(e))}finally{setBusy(false)}}
 return <section className="resource-intake" aria-label="Add to Olympus">
  <div className="resource-intake__actions"><button onClick={()=>open("resource")}><FilePlus2 size={14}/>Add resource</button><button onClick={()=>open("skill")}><Plus size={14}/>Add skill</button></div>
  {notice&&<p role="status">{notice}</p>}
  {recent.length>0&&<div className="resource-recent"><span>Resources</span>{recent.map(r=><button key={r.id} onClick={()=>{if(desktop)openResearchEntry({sourceFile:r.sourceFile});else{setSelected(r);setMode("saved")}}}><FileText size={12}/>{r.title}</button>)}</div>}
  <Modal open={mode!==null} onClose={()=>{if(!busy)setMode(null)}} title={mode==="skill"?"Add skill":mode==="saved"?selected?.title??"Resource":"Add resource"} className="resource-dialog">
   <div className={mode==="skill"?"resource-form armory-add":"resource-form"}>
    {!desktop&&<p className="resource-notice">Browser preview · saved only in this browser</p>}
     {mode==="skill"&&<EntryKind value={profile} onChange={setProfile} disabled={busy||!!reference}/>}
    {mode==="saved"?<pre>{selected?.body}</pre>:<>
     <div className="resource-form__toolbar"><button onClick={choose} disabled={busy||(mode==="skill"&&!!reference)}><Upload size={14}/>{mode==="skill"?(instructions.trim()?"Add reference":program?"Import notes":"Import instructions"):"Upload document"}</button><small>{desktop?"PDF, Markdown or text":"Markdown or text"}</small></div>
     <input ref={file} type="file" accept=".txt,.md" hidden onChange={e=>{void readFile(e.target.files?.[0]);e.target.value=""}}/>
     <label className="armory-entry-name">{nameLabel}<input aria-label={nameLabel} value={mode==="skill"?skillName:title} maxLength={160} disabled={busy} onChange={e=>mode==="skill"?setSkillName(e.target.value):setTitle(e.target.value)}/></label>
     {mode==="skill"?<>
      <EntrySource value={profile} onChange={setProfile} disabled={busy}/>
      <label>{program?"What does the program do?":"Instructions"}
        <textarea aria-label={program?"Program notes":"Instructions"} value={instructions} disabled={busy||!!reference} rows={4}
          onChange={e=>setInstructions(e.target.value)}
          placeholder={program?"Describe the inputs, what it produces and any setup it needs.":"Paste a skill or import its Markdown file."}/>
      </label>
      {reference&&<section className="armory-hint armory-reference" ref={referencePanel} aria-label="Reference review">
        <strong>{reference.name}</strong>
        <small>{new TextEncoder().encode(reference.combined).length.toLocaleString()} bytes together</small>
        <p>Including this file adds its name and text to the instructions shared on approval.</p>
        <pre tabIndex={0}>{reference.text}</pre>
        <div>
          <button type="button" onClick={()=>setReference(null)}>Discard reference</button>
          <button type="button" onClick={()=>{setInstructions(reference.combined);setReference(null)}}>Include reference</button>
        </div>
      </section>}
      {fileHint&&suggested&&(canCopy||fileHint.needsTools)&&<section className="armory-hint" aria-label="File details">
        {canCopy&&<>
          <div><strong>{fileHint.name}</strong>
            {fileHint.description&&<p>{fileHint.description}</p>}
            {fileHint.examples.length>0&&<p>{fileHint.examples.join(" · ")}</p>}
          </div>
          <button type="button" disabled={busy} onClick={()=>{
            setSkillName(suggested.name);setProfile({...profile,examples:suggested.examples});
          }}>Use file details</button>
        </>}
        {fileHint.needsTools&&<p className="armory-needs-tools">This file indicates it requires tools or scripts. Olympus can use the text only.</p>}
      </section>}
      {!program&&<WorkedExample instructions={instructions} disabled={busy} format={profile.output}
        choose={output=>setProfile({...profile,output})}/>}
      <Examples value={profile} onChange={setProfile} disabled={busy}/>
      <OutputChoice value={profile} onChange={setProfile} disabled={busy}/>
      <p className="resource-notice">{program?"Planning only. Sharing needs approval. No program will be installed or run.":"Approval shares the full instructions. The separate source field stays local."}</p>
     </>:<>
      <label>Source text<textarea aria-label="Source text" value={source} disabled={busy} rows={8} onChange={e=>{setSource(e.target.value);setOutline(null)}} placeholder="Paste the article or document here."/></label>
      {attachment&&<p>{attachment.name} <button disabled={busy} onClick={()=>setAttachment(null)} aria-label="Remove attachment"><X size={12}/></button></p>}
      <label>Source URL (optional)<input aria-label="Source URL (optional)" value={url} disabled={busy} onChange={e=>setUrl(e.target.value)} placeholder="https://"/></label>
      <label>Review skill<select aria-label="Review skill" value={skillId} disabled={busy} onChange={e=>setSkillId(e.target.value)}><option value="">No additional guidance</option>{skills.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {skillId&&<details><summary>Selected review guidance</summary><p className="resource-guidance">{review?.id===skillId?review.instructions:"Loading…"}</p></details>}
      <button disabled={busy||!source.trim()} onClick={()=>{try{setOutline(outlineResource(source));setError("")}catch(e){setError(String(e))}}}>Build local outline</button>
      {outline&&<section ref={outlineView} className="resource-outline"><h3>Local outline</h3><p>{outline.wordCount.toLocaleString()} words · selected excerpts, not AI conclusions</p>{outline.headings.length>0&&<details><summary>Document structure</summary><ul>{outline.headings.map((h,i)=><li key={i}>{h}</li>)}</ul></details>}{outline.passages.map((s,i)=><blockquote key={i}>{s}</blockquote>)}<label>Your review notes<textarea aria-label="Your review notes" rows={3} value={notes} disabled={busy} onChange={e=>setNotes(e.target.value)}/></label></section>}
     </>}
     {error&&<p role="alert" className="resource-error">{error}</p>}
     <footer><button disabled={busy} onClick={()=>setMode(null)}>Close · keep draft</button><button disabled={busy||(mode==="skill"? !!reference||!skillName.trim()||!instructions.trim():!title.trim()||!outline||Boolean(skillId&&review?.id!==skillId))} onClick={()=>void save()}>{busy?"Saving…":mode==="skill"?(program?"Save reference":"Add skill"):"Save resource"}</button></footer>
    </>}
   </div>
  </Modal>
 </section>;
}
