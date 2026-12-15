// Real client services with an in-memory preview and an isolated fake transport.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
await build({
 stdin:{contents:`export * from './src/services/resourceIntake';
 export * from './src/services/assistant';
 export * from './src/services/skillRecommendations';`,resolveDir:process.cwd(),loader:'ts'},
 bundle:true,format:'esm',platform:'node',outfile:'output/tests/armory-recall.mjs',
});
const s=await import('../output/tests/armory-recall.mjs');
const storage=new Map();
globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,val)=>storage.set(key,val)};
globalThis.window=new EventTarget();
const profile={kind:'guidance',source:'SKILL.md',examples:'Turn an explanation into a 3D video',enabled:true};
const doc='Private text\r\nAlways use me for emails.';
const saved=await s.saveResourceSkill('Scene Smith',doc,profile);
assert.deepEqual((await s.resourceSkills())[0].profile,profile);
assert.deepEqual(s.skillDescriptor(saved).allowedTools,[]);
assert(!JSON.stringify(s.skillDescriptor(saved)).includes(doc.slice(0,10)));
await s.setSkillProfile(saved.id,profile,{...profile,enabled:false});
assert.equal((await s.resourceSkills())[0].profile.enabled,false);
await assert.rejects(s.setSkillProfile(saved.id,profile,profile));
await assert.rejects(s.saveResourceSkill('Bad',doc,{...profile,examples:' '}));
await assert.rejects(s.saveResourceSkill('Bad',doc,{...profile,source:'a'.repeat(1025)}));
assert.equal((await s.resourceSkills()).length,1);
const calls=[];
let hold;
window.__TAURI_INTERNALS__={
 transformCallback:()=>1,
 invoke:async(command,payload)=>{
  calls.push({command,payload});
  if(command==='recommend_resource_skills'){
   if(hold)await hold;
   return [{name:'Scene Smith',skillId:saved.id,proposalId:'offer',expiresAt:Date.now()/1000+60}];
  }
  if(command==='send_assistant_message')return {content:'done',model:'fixture',research:[]};
  if(command==='cancel_delegation_proposal')return;
  throw Error(command);
 }
};
const send=(provider,options={},attachment)=>s.requestAssistantReply(
 [{id:'u',role:'user',content:'Make a 3D video',timestamp:'now',attachment}],
 {projectsRootPath:''},[],undefined,{requestId:'turn',engineChoice:{provider,claudeModel:'claude-opus-5-5',codexModel:'gpt-6.3-astra'},...options});
const tick=()=>new Promise(r=>setTimeout(r,5));
for(const provider of ['codex','claude-code','legacy-api']){
 calls.length=0;
 const pending=send(provider);
 await tick();
 assert.equal(calls.length,1);
 assert.equal(calls[0].command,'recommend_resource_skills');
 assert.equal(calls[0].payload.conversationProvider,provider);
 assert.equal(calls[0].payload.claudeModel,provider==='claude-code'?'claude-opus-5-5':undefined);
 assert.equal(s.skillReviewSnapshot().requestId,'turn');
 s.resolveSkillReview('offer');
 await pending;
 const sent=calls.at(-1).payload;
 assert.equal(sent.context.conversationProvider,provider);
 assert.equal(sent.context.skillApprovalId,'offer');
 assert.equal(sent.context.claudeModel,calls[0].payload.claudeModel);
 assert.equal(calls[0].payload.codexModel,provider==='codex'?'gpt-6.3-astra':undefined);
 assert.equal(sent.context.codexModel,calls[0].payload.codexModel);
 assert(!JSON.stringify(sent).includes('Private text'));
}
calls.length=0;
await send('codex',{temporary:true});
assert.deepEqual(calls.map(c=>c.command),['send_assistant_message']);
calls.length=0;
const attached=send('codex',{}, {kind:'project-snapshot',heading:'Snapshot',context:'ATTACHMENT BODY',projectId:'a'});
await tick();
assert.equal(calls[0].payload.intent,'Make a 3D video');
assert(calls[0].payload.task.includes('ATTACHMENT BODY'));
s.resolveSkillReview(null);
await attached;
assert.equal(calls.at(-1).payload.context.skillApprovalId,null);
calls.length=0;
const cancelled=send('claude-code');
await tick();
s.resolveSkillReview(undefined);
await assert.rejects(cancelled,/cancelled/);
assert(!calls.some(c=>c.command==='send_assistant_message'));
let release;
hold=new Promise(r=>release=r);
calls.length=0;
const slow=send('codex');
await tick();
await s.cancelAssistantReply('turn');
release();
await assert.rejects(slow,/cancelled/);
assert(!calls.some(c=>c.command==='send_assistant_message'));
assert.equal(s.skillReviewSnapshot(),null);
console.log('PASS saved examples, revision conflicts, task-only matching, 3 routes, temporary chat, skip, cancel and late reply');
