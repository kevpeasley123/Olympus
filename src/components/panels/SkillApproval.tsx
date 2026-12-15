import {useEffect,useState,useSyncExternalStore} from "react";
import {Modal} from "../Modal";
import {resolveSkillReview,skillReviewSnapshot,subscribeSkillReview} from "../../services/skillRecommendations";
import "./resourceIntake.css";

import {resourceSkill} from "../../services/resourceIntake";
import type {SkillRecommendation} from "../../services/skillRecommendations";

function ReviewText({item}:{item:SkillRecommendation}){
 const [status,setStatus]=useState("");
 async function inspect(){
   try{
     const saved=await resourceSkill(item.skillId);
     const bytes=new TextEncoder().encode(saved.instructions);
     const digest=await crypto.subtle.digest("SHA-256",bytes);
     const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
     if(hash!==item.contentHash)throw Error("This document changed. Cancel and request a fresh review.");
     setStatus(saved.instructions);
   }catch(e){setStatus(String(e))}
 }
 return <details onToggle={e=>{if(e.currentTarget.open&&!status)void inspect()}}>
  <summary>{item.version==="Saved program notes"?"Review program notes":"Review instructions"}</summary>
  <pre className="resource-guidance">{status||"Reading the saved text…"}</pre>
 </details>;
}

export function SkillApproval(){
 const review=useSyncExternalStore(subscribeSkillReview,skillReviewSnapshot);
 const [now,setNow]=useState(Date.now());
 useEffect(()=>{if(!review)return;setNow(Date.now());const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[review]);
 return <Modal open={!!review} title="Use a suggested skill?" onClose={()=>resolveSkillReview(undefined)} className="resource-dialog">
  {review&&<div className="resource-form">
   <p className="resource-notice">Olympus found a match in your Armory. Nothing from this entry has been shared yet.</p>
   <details><summary>Current task</summary><pre>{review.task}</pre></details>
   {review.recommendations.map(r=><section key={r.proposalId} className="resource-offer">
    <h3>{r.name}</h3><p>{r.description}</p><p>{r.reason}</p>
    {r.output&&<p>Ask for {r.output==="scene"?"a 3D scene":"a data table"} alongside the reply. Preview and saving are separate.</p>}
    <p className="resource-notice">{r.byteCount.toLocaleString()} bytes · {r.provider} / {r.model} · this request only</p>
    {(r.version==="Saved skill"||r.version==="Saved program notes")&&<ReviewText item={r}/>}
    <details><summary>Version and source</summary><p className="resource-guidance">{r.version}<br/>{r.source}<br/>SHA256: {r.contentHash}</p></details>
    <button disabled={r.expiresAt*1000<=now} onClick={()=>resolveSkillReview(r.proposalId)}>{r.expiresAt*1000<=now?"Review expired; cancel and retry":r.version==="Saved program notes"?`Share ${r.name} notes for planning`:`Use ${r.name} for this request`}</button>
   </section>)}
   <p className="resource-notice">Approval sends the selected text with this request and your usual chat context. It grants no permission to install or run anything.</p>
   <footer><button onClick={()=>resolveSkillReview(undefined)}>Cancel request</button><button onClick={()=>resolveSkillReview(null)}>Continue without a skill</button></footer>
  </div>}
 </Modal>;
}
