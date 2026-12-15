// Bundled solely for the offline debug acceptance profile. No provider calls.
import { invoke } from "@tauri-apps/api/core";
import {readOutput,sceneDemo} from "../src/services/armoryOutputs";
import {createSceneRenderer} from "../src/services/sceneRenderer";
import {encodeMovie} from "../src/services/sceneVideo";
import {buildArtifactMap,liveTransitions} from "../src/services/artifactStars";
import { getIdentifier } from "@tauri-apps/api/app";
import { RealtimeVoice } from "../src/services/realtimeVoice";
import { localBriefParts } from "../src/services/localBriefAudio";
import { loadModelCatalog } from "../src/services/modelRouting";
import { briefStartupState, loadBriefDetails, recentPreview } from "../src/services/skillRuns";

const sample = "Good morning, sir. I'd take the library up on that six-seat lab for Thursday. They need an answer by noon today. You wanted to see where people get stuck before anyone explains the prototype. In the auditorium, you'd get forty people watching one person try it. In the lab, you could watch six people make their own first attempt.\n\nOne thought on the garden guide. The volunteers noticed the warning and still picked the only plant we named. What if the problem is the lack of a second choice? That bird study gives us a way to test the idea on one page before we redesign anything.";
const profile = await invoke("acceptance_profile");
if (!profile?.active || await getIdentifier()!=="com.projectolympus.acceptance"
    || !profile.dir.replaceAll("\\","/").endsWith("/output/native-brief-smoke/fixture")) {
  throw Error("This check requires its dedicated synthetic acceptance profile.");
}
const id = "test-"+crypto.randomUUID();
const results = {id};
async function write(stage, data) {
  await invoke("append_conversation_messages",{
    conversationId:id,
    messages:[{id:id+"-"+stage,role:"user",timestamp:"08:30",content:JSON.stringify({stage,...data})}]
  });
}
const assert=(condition,reason)=>{if(!condition)throw Error(reason)};
await write("start",{});
try {
  await invoke("save_settings",{settings:{"briefing.workflow.v1":"harness","chatMemory.use":"false"}});
  const selected = await briefStartupState(id);
  assert(selected.workflow==="harness"&&!selected.saved,"Unexpected starting state");
  const catalog=await loadModelCatalog();
  assert(catalog.routes.some(route=>route.capability===catalog.defaultCapability),"Invalid native model catalog");
  const engineSettings=await invoke("load_engine_settings");
  assert(engineSettings["briefing.workflow.v1"]==="harness"&&!Object.hasOwn(engineSettings,"chatMemory.use"),"Unrelated settings leaked into the picker");
  results.workflow=selected.workflow;
  // A single stable synthetic entry lets a second cold boot verify persistence.
  const name="Acceptance scene guide";
  const instructions="Outline three scenes. Do not download the tool.";
  const profile={kind:"guidance",enabled:true,examples:"Make a 3D video",source:"Synthetic local reference"};
  const lookup=await invoke("resource_skill_index");
  const hit=lookup.find(([,title])=>title===name);
  const saved=hit?await invoke("resource_skill",{id:hit[0]}):await invoke("add_resource_skill",{name,instructions,profile});
  assert(saved.instructions===instructions&&saved.profile.examples===profile.examples,"Saved skill did not round trip");
  const task="Create a 3D video explaining waves";
  const query={task,intent:task,capability:"PRIMARY",requestId:id,conversationProvider:"codex"};
  const matches=await invoke("preview_resource_skill_matches",{task:"Make a 3D animation of an eclipse"});
  assert(matches.length===1&&matches[0].skillId===saved.id,"Preview missed a 3D animation request");
  assert(!(await invoke("preview_resource_skill_matches",{task:"Explain how a 3D printer works"})).length,"False match");
  const offers=await invoke("recommend_resource_skills",query);
  const astra=await invoke("recommend_resource_skills",{...query,codexModel:"gpt-6.3-astra"});
  assert(astra.length===1&&astra[0].model==="gpt-6.3-astra"&&offers[0].model==="gpt-6.1-sol","Skill model mismatch");
  await invoke("cancel_delegation_proposal",{proposalId:astra[0].proposalId});
  assert(offers.length===1&&offers[0].skillId===saved.id&&offers[0].provider==="codex","Native skill suggestion missing");
  assert(!JSON.stringify(offers).includes(instructions),"Suggestion leaked a skill body");
  await invoke("cancel_delegation_proposal",{proposalId:offers[0].proposalId});
  const quiet=await invoke("recommend_resource_skills",{...query,intent:"Summarize this",task:"Summarize this\n\n"+task});
  assert(quiet.length===0,"An attached passage nominated a skill");
  const manual={...query,task:"Explain your approach",intent:"Explain your approach",requestedSkill:{id:saved.id,revision:saved.revision}};
  const selection=await invoke("recommend_resource_skills",manual);
  assert(selection.length===1&&selection[0].skillId===saved.id&&selection[0].reason.includes("selected"),"Native Armory selection missing");
  await invoke("cancel_delegation_proposal",{proposalId:selection[0].proposalId});
  const rendering={...profile,output:"scene",except:"file size"};
  await invoke("set_resource_skill_profile",{id:saved.id,revision:saved.revision,expected:profile,profile:rendering});
  try{
    const match=(await invoke("recommend_resource_skills",query))[0];
    const excluded="Compare 3D video file-size estimates";
    assert(!(await invoke("preview_resource_skill_matches",{task:excluded})).length,"Local exception missed");
    assert(!(await invoke("recommend_resource_skills",{...query,intent:excluded,task:excluded})).length,"Chat ignored local exception");
    assert(match?.output==="scene","The operator-selected format was missing from review");
    await invoke("cancel_delegation_proposal",{proposalId:match.proposalId});
  }finally{await invoke("set_resource_skill_profile",{id:saved.id,revision:saved.revision,expected:rendering,profile})}
  const disabled={...profile,enabled:false};
  await invoke("set_resource_skill_profile",{id:saved.id,revision:saved.revision,expected:profile,profile:disabled});
  try {
    assert((await invoke("recommend_resource_skills",query)).length===0,"Paused skill was still offered");
  } finally {
    await invoke("set_resource_skill_profile",{id:saved.id,revision:saved.revision,expected:disabled,profile});
  }
  const claude=await invoke("recommend_resource_skills",{...query,conversationProvider:"claude-code",claudeModel:"claude-opus-5-5"});
  assert(claude.length===1&&claude[0].model==="claude-opus-5-5","Native Claude skill route changed");
  await invoke("cancel_delegation_proposal",{proposalId:claude[0].proposalId});
  const revised=await invoke("revise_resource_skill",{expected:saved,text:"Test a second version."});
  assert(revised.revision===saved.revision+1&&!revised.profile.enabled,"Edited skill wasn't paused");
  const previous=await invoke("previous_resource_skill_text",{id:saved.id,revision:revised.revision});
  assert(previous===instructions,"Rollback text mismatch");
  const back=await invoke("revise_resource_skill",{expected:revised,text:previous});
  assert(back.revision===saved.revision+2&&!back.profile.enabled,"Rollback must require fresh enrollment");
  await invoke("set_resource_skill_profile",{id:saved.id,revision:back.revision,expected:disabled,profile});
  let stale=false;
  try{await invoke("recommend_resource_skills",manual)}catch(e){stale=String(e).includes("changed")}
  assert(stale,"Native chat accepted a selection from before a revision");
  results.armory={manual:true,astra:astra[0].model,revision:back.revision,restored:!!hit,model:offers[0].model,alternate:claude[0].model};
  assert(!await invoke("active_chat_brief",{conversationId:id}),"Unexpected active briefing");
  assert(!await invoke("cancel_opening_brief",{runId:"skill-"+id}),"Unknown cancellation accepted");
  const mail=await invoke("gmail_brief_status");
  assert(mail.account===null&&!mail.busy,"Expected no test mailbox");
  const list=await invoke("list_conversations",{limit:5});
  assert(list.some(chat=>chat.id===id),"Synthetic chat is missing");
  const messages=await invoke("load_conversation",{id});
  assert(messages.length===1&&messages[0].id===id+"-start","Could not restore test conversation");
  const runId="skill-"+id;
  const messageId="conversation-briefing-"+runId;
  const spoken="The lab gives you six independent attempts.";
  await write("seed",{id});
  for(let poll=0;poll<24;poll++){
    if((await invoke("list_skill_runs",{runId})).length)break;
    await new Promise(resolve=>setTimeout(resolve,400));
  }
  // A saved read remains inspectable across startup, but must not
  // impersonate a current run. Exercise WebView2 + native SQLite IPC.
  const restored=await invoke("agent_events",{runId,limit:200});
  assert(restored.length===3&&restored[1].kind==="source_read","Missing native artifact outcome");
  const mapping=buildArtifactMap([],[],restored,new Set());
  const rows=mapping.history.get("folder:vault/Research/Workshops");
  assert(rows?.map(row=>row.state).join()==="read,requested","Folder history did not restore");
  assert(rows[0].event.runId===runId&&rows[0].event.agent==="research"&&rows[0].event.detail===null,"Unexpected attribution");
  assert(mapping.active.size===0&&liveTransitions()(mapping.steps,new Set()).length===0,"Backfill produced activity");
  results.starHistory=rows.map(row=>row.state);
  results.replayedPulses=0;
  const check=async()=> (await invoke("vision_report",{days:7})).expectations.flatMap(e=>e.checks).find(c=>c.id==="brief.delivered");
  const startScore=await check();
  assert(!(await briefStartupState(id)).saved,"Unpublished run was visible");
  await invoke("append_conversation_messages",{conversationId:id,
    messages:[{id:messageId,role:"assistant",timestamp:"08:31",content:spoken}]});
  const after=await check();
  assert(after.passed===startScore.passed+1,"No publication receipt");
  const beforeLookup=performance.now();
  const current=await briefStartupState(id);
  const recent=recentPreview(current,Date.now());
  assert(recent?.brief===spoken && Object.keys(recent).length===3,"Unexpected saved-preview payload");
  results.lookupMs=Math.round(performance.now()-beforeLookup);
  assert(recent?.id===runId,"Missing the dated preview");
  assert(!(await briefStartupState(id+"-different")).saved,"Preview crossed chats with memory disabled");
  assert(!(await briefStartupState(id,false)).saved,"Fresh request was given old output");
  assert((await loadBriefDetails(messageId,spoken))?.items[0].headline==="Workshop","Could not read the original result");
  assert(!await loadBriefDetails(messageId,"Replacement text"),"Unmatched text got the old evidence");
  results.preview=recent.id;
  const historyId=id+"-large";
  const history=Array.from({length:240},(_,i)=>({id:historyId+"-"+i,role:i%2?"assistant":"user",
    timestamp:"08:31",content:"Workshop question "+i+". "+spoken.repeat(4)}));
  await invoke("append_conversation_messages",{conversationId:historyId,messages:history});
  results.loadMs=[];
  for(let i=0;i<5;i++){
    const start=performance.now();
    const rows=await invoke("load_conversation",{id:historyId});
    results.loadMs.push(Math.round(performance.now()-start));
    assert(rows.length===240&&rows[239].id===history[239].id,"Chat history mismatch");
  }
  await write("desktop",{workflow:selected.workflow});
  const times=[];
  const receipts=[];
  const voice = new RealtimeVoice({
    audio:()=>{
      const el = new Audio();
      const info = {};
      times.push(info);
      el.addEventListener("playing",()=>{info.start=Math.round(performance.now()-start);});
      el.addEventListener("ended",()=>{info.end=Math.round(performance.now()-start);});
      return el;
    }
  });
  let done;
  const finished = new Promise(resolve=>{done=resolve;});
  voice.configure({update:(_,meta)=>{
    receipts.push(meta.playback);
    if(meta.playback!=="pending")done();
  }});
  await voice.applyPreferences({autoSpeak:true,speechProvider:"local",localVoice:"af_sarah"});
  const prep=performance.now();
  await invoke("prepare_local_brief_voice",{key:id+"-cancel",release:false});
  await invoke("prepare_local_brief_voice",{key:id+"-cancel",release:true});
  await invoke("prepare_local_brief_voice",{key:id,release:false});
  await invoke("prepare_local_brief_voice",{key:id+"-cancel",release:true});
  results.preparationMs=Math.round(performance.now()-prep);
  // Model generation normally takes much longer. Keep this delay separate
  // from playback latency, and include both in the report.
  await new Promise(resolve=>setTimeout(resolve,4000));
  results.preparationLeadMs=Math.round(performance.now()-prep);
  const start=performance.now();
  void voice.replay(sample,"conversation-briefing-skill-"+id);
  await Promise.race([finished,new Promise((_,reject)=>setTimeout(()=>reject(Error("Audio timeout")),155000))]);
  results.clips=times;
  results.receipts=receipts;
  results.expected=localBriefParts(sample).length;
  results.wordsPerClip=localBriefParts(sample).map(part=>part.split(/\s+/).length);
  results.gapsMs=times.slice(1).map((clip,i)=>clip.start-times[i].end);
  assert(receipts.join()==="pending,completed","Expected one complete playback");
  assert(times.length===results.expected&&times.length>=2,"Unexpected part count");
  assert(times.every((t,i)=>t.end>t.start&&(!i||t.start>=times[i-1].end)),"Incomplete or overlapping playback");
  // This is a fixture scene. The acceptance app never generates or saves a file.
  const canvas=document.createElement("canvas");
  const data=readOutput("scene",JSON.stringify({...sceneDemo,shots:[{...sceneDemo.shots[0],seconds:2}]}));
  const renderer=createSceneRenderer(canvas,data);
  try{
    const bytes=await encodeMovie(canvas,renderer,2,new AbortController().signal,()=>{});
    const url=URL.createObjectURL(bytes);
    try{
      const video=document.createElement("video");
      video.muted=true;
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error("Desktop decode timeout")),15000);
        video.onloadeddata=()=>{clearTimeout(timer);resolve()};
        video.onerror=()=>{clearTimeout(timer);reject(Error("WebView2 rejected the local movie"))};
        video.src=url;
      });
      assert(video.videoWidth===1280&&video.videoHeight===720&&Math.abs(video.duration-2)<.05,"Desktop movie dimensions or duration changed");
      results.movie={width:video.videoWidth,height:video.videoHeight,duration:video.duration,bytes:bytes.size};
    }finally{URL.revokeObjectURL(url)}
  }finally{renderer.dispose()}
  await write("pass",results);
} catch (error) {
  await write("fail",{...results,error:String(error).slice(0,240)});
}
