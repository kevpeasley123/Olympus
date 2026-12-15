import { build } from 'esbuild';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

// Drive the real dashboard hook with synthetic IPC. No live engine or mailbox.
const root = resolve('output/brief-reuse');
await mkdir(root, { recursive: true });
await build({ stdin: { contents: `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {useDashboardData} from './src/hooks/useDashboardData';
import {ChatPanel} from './src/components/panels/ChatPanel';
window.calls=[];
window.finishedAt=new Date(Date.now()-(location.search.includes('stale')?40*60_000:60_000)).toISOString();
const previous={id:'old-brief',role:'assistant',kind:'briefing',content:'A previously completed useful brief.',timestamp:'Earlier',at:window.finishedAt};
const completed={id:'old-run',skillId:'opening-brief',status:'completed',startedAt:window.finishedAt,finishedAt:window.finishedAt,output:{brief:previous.content,items:[],coverage:'Synthetic'},engine:'claude-code',agent:'olympus',toolCalls:2};
window.__TAURI_INTERNALS__={transformCallback:()=>1,unregisterCallback:()=>{},invoke:async(command,args)=>{
 window.calls.push({command,args});
 if(command==='model_routes')return {routes:[],defaultCapability:'test'};
 if(command==='list_conversations')return [];
 if(command==='load_persisted_state')return {settings:{voicePreferences:JSON.stringify({briefOnOpen:true,autoSpeak:!location.search.includes('muted'),speechProvider:location.search.includes('cloud')?'openai':'local'}),'briefing.workflow.v1':'harness'},toolStates:[],conversationId:'fixture',conversation:location.search?[]:[previous],hasConversations:true};
 if(command==='begin_operator_session')return {currentStartedAt:new Date().toISOString(),previousStartedAt:null};
 if(command==='scan_tracked_projects'&&location.search.includes('slow-scan'))return new Promise(resolve=>{window.finishScan=()=>resolve({projects:[],warnings:[]})});
 if(command==='scan_tracked_projects')return {projects:[],warnings:[]};
 if(command==='gmail_brief_status'){
   if(location.search.includes('scheduled')){
     const step=window.calls.filter(c=>c.command==='gmail_brief_status').length;
     const due=step===1, syncing=step===2;
     return {initialSyncPending:due,busy:syncing,account:{enabled:true,status:syncing?'syncing':'connected',
       lastSuccess:new Date(Date.now()-(step<3?86400000:0)).toISOString(),lastError:null,nextSync:step<3?null:new Date(Date.now()+300000).toISOString()}};
   }
   if(location.search.includes('unchecked'))throw Error('Unavailable');
   const auth=location.search.includes('auth'),failure=location.search.includes('error');
   return {busy:location.search.includes('busy'),account:{enabled:true,status:auth?'authentication_required':failure?'sync_error':'connected',
    lastSuccess:'2026-12-06T19:20:00Z',lastError:auth?'gmail_authentication_required':failure?'gmail_sync_failed':null,nextSync:null}};
 }
 if(command==='list_skill_runs')return [{...completed,status:location.search.includes('collision')?'running':'completed',output:{...completed.output,brief:'Unpublished experiment.'}}];
 if(command==='active_chat_brief')return location.search.includes('same')&&args.conversationId==='fixture'?{...completed,id:'skill-joined',status:'running',request:location.search.includes('different')?'Different request':null}:null;
 if(command==='brief_startup_state'){
   if(location.search.includes('broken'))throw Error('fixture unavailable');
   return {workflow:'harness',saved:location.search.includes('unpublished')?null:{id:completed.id,finishedAt:window.finishedAt,brief:completed.output.brief,mailLimit:location.search.includes('empty')?'failed':undefined},attempt:{startedAt:window.finishedAt,status:'completed'},lastCompletedAt:window.finishedAt};
 }
 if(command==='start_skill_run'&&location.search.includes('collision'))throw Error('Opening brief is already running.');
 if(command==='start_skill_run'&&location.search.includes('cancel'))return {...completed,id:'skill-cancel',status:'running',finishedAt:null,output:null};
 if(command==='cancel_opening_brief')return args.runId==='skill-cancel';
 if(command==='start_skill_run'&&location.search.includes('switch'))return new Promise(resolve=>{
   window.complete=()=>resolve({...completed,id:'skill-switched',output:{...completed.output,brief:'Original work only.'}});
 });
 if(command==='load_conversation'&&window.hold){window.hold=false;return new Promise(resolve=>{window.finishLoad=()=>resolve([])})}
 if(command==='load_conversation')return window.calls.filter(c=>c.command==='append_conversation_messages'&&c.args.conversationId===args.id).flatMap(c=>c.args.messages);
 if(command==='start_skill_run')return {...completed,id:'new-run',startedAt:new Date().toISOString(),finishedAt:new Date().toISOString(),output:{brief:'A genuinely new brief.',items:[],coverage:'Synthetic'}};
 if(command==='plugin:event|listen')return 1;
 if(['save_settings','save_tool_states','briefing_revoke_scope','plugin:event|unlisten','append_conversation_messages'].includes(command))return null;
 return [];
}};
function App(){
 const data=useDashboardData();window.dashboard=data;
 if(location.search.includes('scheduled') && data.chatSession.id!=='fixture'
   && (data.briefingNotice || data.useAvailableMail))window.staleMailControls=true;
 if(location.search.includes('switch')||location.search.includes('scheduled'))return <ChatPanel companion layout="expanded" voiceSettingsReady={true}
   briefingNotice={data.briefingNotice} onUseAvailableMail={data.useAvailableMail}
   messages={data.chat} onSendMessage={()=>{}} onNewBriefing={data.requestBriefing} briefingPending={data.briefingPending}
   otherBriefPending={data.otherBriefPending} briefCanSwitch={data.briefCanSwitch} returnToBrief={data.returnToBrief}
   dismissBackgroundBrief={data.dismissBackgroundBrief}
   chats={{session:data.chatSession,onNew:data.newChat,onOpen:data.openChat,onDelete:data.deleteChat,onRename:data.renameChat}}/>;
 return <main><p>{data.previousBriefing?.content}</p><button onClick={()=>data.requestBriefing()}>New briefing</button></main>;
}
createRoot(document.getElementById('root')).render(<App/>);
`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, format: 'esm', outfile: resolve(root, 'app.js'), jsx: 'automatic', define: { 'import.meta.env': '{"DEV":false}' }, logLevel: 'warning' });
await writeFile(resolve(root, 'index.html'), '<!doctype html><html><body><div id="root"></div><script type="module" src="app.js"></script></body></html>');
const server = createServer(async (req, res) => {
 try {
  const path=resolve(root,'.'+new URL(req.url,'http://local').pathname.replace(/\/$/,'/index.html'));
  if(!path.startsWith(root+sep))throw Error();
  res.setHeader('Content-Type',extname(path)==='.js'?'text/javascript':'text/html');res.end(await readFile(path));
 }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(5500);
 page.on('pageerror',e=>console.error(e.message,e.stack?.slice(0,270)));
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={};});
 for(const empty of [false,true]){
  await page.goto('http://127.0.0.1:'+server.address().port+(empty?'/?empty':''));
  await page.waitForFunction(()=>window.dashboard?.previousBriefing&&!window.dashboard.briefingPending,null,{timeout:3000});
  assert.equal(await page.evaluate(()=>window.dashboard.previousBriefing.content),'A previously completed useful brief.','never surface an unpublished experiment');
  const historical=await page.evaluate(()=>window.dashboard.briefMailWarning);
  if(empty){
    assert.match(historical.text,/when this brief started/);
    assert.equal(historical.settings,false);
  }else assert.equal(historical,null);
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='start_skill_run').length),0,'reopen must reuse without inference');
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='append_conversation_messages').length),0,'reuse must not append a duplicate chat row');
  assert.equal(await page.evaluate(()=>window.dashboard.openingBriefing),null,'reuse must not trigger automatic speech');
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command.startsWith('gmail_'))),false,'no mail query for a saved preview');
  assert.equal(await page.evaluate(()=>window.dashboard.previousBriefing?.at),await page.evaluate(()=>window.finishedAt),'preview preserves the original completion date');
  assert.equal(await page.evaluate(()=>window.dashboard.chat.length),empty?0:1,'history remains unchanged');
  await page.getByRole('button',{name:'New briefing'}).click();
  await page.waitForFunction(()=>window.dashboard.openingBriefing?.text==='A genuinely new brief.');
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='start_skill_run').length),1,'explicit refresh still generates');
  assert.equal(await page.evaluate(()=>window.calls.find(c=>c.command==='start_skill_run').args.briefChat),'fixture','the chat destination must be explicit');
  assert.match(await page.evaluate(()=>window.calls.find(c=>c.command==='start_skill_run').args.request),/full current briefing/i,'explicit refresh carries full briefing intent to the native runner');
  await page.waitForFunction(()=>window.calls.filter(c=>c.command==='append_conversation_messages').length===1);
  assert.equal(await page.evaluate(()=>window.dashboard.openingBriefing.id),'conversation-briefing-new-run','a new saved brief retains its generating run identity');
 }
 await page.goto('http://127.0.0.1:'+server.address().port+'/?slow-scan');
 await page.waitForFunction(()=>!!window.finishScan&&!!window.dashboard.previousBriefing);
 assert.equal(await page.evaluate(()=>window.dashboard.projectScan.status),'loading');
 await page.evaluate(()=>window.finishScan());
 await page.waitForFunction(()=>window.dashboard.projectScan.status==='ready');
 assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='brief_startup_state').length),1);
 assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='start_skill_run')),false);
 await page.goto('http://127.0.0.1:'+server.address().port+'/?busy');
 await page.waitForFunction(()=>window.dashboard?.previousBriefing?.at===window.finishedAt,null,{timeout:3000});
 await page.evaluate(()=>window.dispatchEvent(new Event("olympus:memory-use-disabled")));
 await page.waitForFunction(()=>!window.dashboard.previousBriefing);
 assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='prepare_local_brief_voice')),false);
 assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='start_skill_run')),false);
 for(const scenario of ['unpublished','broken']){
   await page.goto('http://127.0.0.1:'+server.address().port+'/?'+scenario);
   await page.waitForFunction(()=>window.calls.some(c=>c.command==='brief_startup_state')&&!window.dashboard.briefingPending,null,{timeout:3000});
   assert.equal(await page.evaluate(()=>window.dashboard.previousBriefing),null);
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='start_skill_run')),false,'missing receipts cannot cause an extra automatic generation');
 }
 await page.goto('http://127.0.0.1:'+server.address().port+'/?stale');
 await page.waitForFunction(()=>window.dashboard.openingBriefing?.text==='A genuinely new brief.');
 const prep=await page.evaluate(()=>window.calls.find(c=>c.command==='prepare_local_brief_voice'));
 assert.equal(prep.args.release,false);
 assert.deepEqual(Object.keys(prep.args).sort(),['key','release']);
 assert.equal(await page.evaluate(()=>window.calls.find(c=>c.command==='start_skill_run').args.request),null,'automatic opening does not invent an explicit refresh request');
 for(const [scenario,notice] of [['auth',/reconnect Gmail/i],['error',/sync failed/i],['unchecked',/couldn.t check/i]]){
   await page.goto('http://127.0.0.1:'+server.address().port+'/?stale-'+scenario);
   await page.waitForFunction(()=>window.dashboard?.openingBriefing&&!window.dashboard.briefingPending);
   assert.match(await page.evaluate(()=>window.dashboard.briefMailWarning?.text??''),notice);
   if(scenario!=='unchecked')assert.match(await page.evaluate(()=>window.dashboard.briefMailWarning.text),/Last sync/i);
   assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command.startsWith('gmail_')&&c.command!=='gmail_brief_status').length),0);
   assert.equal(await page.evaluate(()=>window.dashboard.openingBriefing.text),'A genuinely new brief.');
   await page.evaluate(()=>window.dashboard.newChat());
   await page.waitForFunction(()=>!window.dashboard.briefMailWarning);
 }
 for(const scenario of ['stale-cancel','stale-busy-cancel']){
   await page.goto('http://127.0.0.1:'+server.address().port+'/?'+scenario);
   const waiting=scenario.includes('busy');
   await page.waitForFunction(command=>window.calls.some(c=>c.command===command),waiting?'gmail_brief_status':'start_skill_run',{timeout:3000});
   await page.evaluate(()=>window.dashboard.cancelBriefing());
   await page.waitForFunction(()=>!window.dashboard.briefingPending,null,{timeout:1500});
   assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='cancel_opening_brief').length),waiting?0:1);
   assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='start_skill_run').length),waiting?0:1);
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='append_conversation_messages')),false);
   assert.equal(await page.evaluate(()=>window.dashboard.openingBriefing),null);
   assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='load_persisted_state').length),1,'brief selection must not reload the entire chat');
 }
 for(const scenario of ['muted','cloud']){
   await page.goto('http://127.0.0.1:'+server.address().port+'/?stale-'+scenario);
   await page.waitForFunction(()=>window.dashboard?.openingBriefing&&!window.dashboard.briefingPending);
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='prepare_local_brief_voice')),false);
 }
 for(const target of ['same','other','same-different']){
   await page.goto('http://127.0.0.1:'+server.address().port+'/?stale-collision-'+target);
   await page.waitForFunction(()=>window.calls.some(c=>c.command==='active_chat_brief'));
   if(target==='same')await page.evaluate(()=>window.dashboard.cancelBriefing());
   await page.waitForFunction(()=>!window.dashboard.briefingPending);
   const calls=await page.evaluate(()=>window.calls.filter(c=>c.command==='prepare_local_brief_voice'));
   assert.deepEqual(calls.map(c=>c.args.release),[false,true]);
   assert.equal(calls[0].args.key,calls[1].args.key);
   assert.equal(await page.evaluate(()=>window.calls.some(c=>['append_conversation_messages','cancel_opening_brief'].includes(c.command))),false);
   assert.equal(await page.evaluate(()=>window.dashboard.openingBriefing),null);
   if(target==='same')assert.match(await page.evaluate(()=>window.dashboard.briefingNotice),/pre-existing run continues/);
   else assert.match(await page.evaluate(()=>window.dashboard.chatError),/already running/);
 }
 await page.goto('http://127.0.0.1:'+server.address().port+'/?stale-scheduled');
 await page.getByText(/Switching chats skips/).waitFor({timeout:4000});
 await page.getByRole('button',{name:'New chat',exact:true}).click();
 await page.waitForFunction(()=>window.dashboard.chatSession.id!=='fixture'&&!window.dashboard.briefingPending);
 assert.equal(await page.evaluate(()=>!!window.staleMailControls),false,'no render of the new chat may inherit the mail wait');
 assert.equal(await page.evaluate(()=>window.calls.some(c=>['start_skill_run','cancel_opening_brief','gmail_sync','append_conversation_messages','prepare_local_brief_voice'].includes(c.command))),false);
 assert.equal(await page.evaluate(()=>window.dashboard.briefingNotice),null);
 for(const skip of [false,true]){
   await page.goto('http://127.0.0.1:'+server.address().port+'/?stale-scheduled');
   await page.waitForFunction(()=>window.calls.some(c=>c.command==='gmail_brief_status'));
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='start_skill_run')),false,'do not outrun the scheduled startup sync');
   if(skip) await page.getByRole('button',{name:'Use available mail'}).click();
   await page.waitForFunction(()=>!!window.dashboard.openingBriefing);
   const steps=await page.evaluate(()=>window.calls.filter(c=>c.command==='gmail_brief_status').length);
   assert(skip?steps<3:steps===3);
   assert.equal(await page.evaluate(()=>!!window.dashboard.briefMailWarning),skip);
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='gmail_sync')),false);
 }
 for(const back of [false,true]){
   await page.goto('http://127.0.0.1:'+server.address().port+'/?stale-switch');
   try{await page.waitForFunction(()=>!!window.complete)}catch(e){console.error(await page.evaluate(()=>[window.calls.map(c=>c.command).slice(-20),document.body.innerText.slice(0,170)]));throw e}
   assert(await page.getByRole('button',{name:'New chat',exact:true}).isEnabled());
   assert.equal(await page.evaluate(()=>window.dashboard.openChat('other','Other chat')),null,'switch while a brief runs');
   await page.waitForFunction(()=>window.dashboard.chatSession.id==='other');
   await page.getByText('Preparing the brief in your original chat.').waitFor();
   assert.equal(await page.evaluate(async()=>{try{await window.dashboard.deleteChat('fixture');return false}catch{return true}}),true);
   if(back)await page.evaluate(()=>window.dashboard.openChat('fixture','Origin'));
   await page.evaluate(()=>window.complete());
   await page.waitForFunction(()=>!window.dashboard.briefingPending);
   const saves=await page.evaluate(()=>window.calls.filter(c=>c.command==='append_conversation_messages').map(c=>c.args));
   assert.deepEqual(saves.map(s=>s.conversationId),['fixture']);
   assert.equal(saves[0].messages[0].voice.playback,'skipped','no surprise audio after navigating');
   assert.equal(await page.evaluate(()=>window.dashboard.openingBriefing),null);
   assert.equal(await page.evaluate(()=>window.dashboard.chat.length),back?1:0);
   if(!back)await page.getByRole('button',{name:'Open brief',exact:true}).click();
   await page.waitForFunction(()=>window.dashboard.chatSession.id==='fixture');
   assert.deepEqual(await page.evaluate(()=>window.dashboard.chat.map(m=>m.content)),['Original work only.']);
 }
 await page.goto('http://127.0.0.1:'+server.address().port+'/?stale-switch-race');
 await page.waitForFunction(()=>!!window.complete);
 await page.getByRole('button',{name:'New chat',exact:true}).click();
 await page.waitForFunction(()=>window.dashboard.chatSession.id!=='fixture');
 await page.evaluate(()=>{window.hold=true;void window.dashboard.openChat('fixture','Origin')});
 await page.waitForFunction(()=>!!window.finishLoad);
 await page.evaluate(()=>window.complete());
 await page.waitForFunction(()=>!!window.dashboard.returnToBrief);
 await page.evaluate(()=>window.finishLoad());
 await page.waitForFunction(()=>window.dashboard.chatSession.id==='fixture');
 assert.deepEqual(await page.evaluate(()=>window.dashboard.chat.map(m=>m.content)),['Original work only.']);
 assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='load_conversation').length),2);
 assert.deepEqual(errors,[]);
 console.log('PASS real dashboard hook: reuse preserves dated preview without append or speech; explicit refresh generates and saves once');
}finally{await browser.close();await new Promise(r=>server.close(r));}
