import { build } from 'esbuild';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

// Real dashboard hook and chat-history view, synthetic IPC only. No provider or mailbox.
const root = resolve('output/dashboard-navigation');
await mkdir(root, { recursive: true });
await build({ stdin: { contents: `
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {useDashboardData} from './src/hooks/useDashboardData';
import {selectConversationProvider} from './src/services/conversationProvider';
import {saveModelSelection,consumeNextModel,endChatModelScope,loadModelCatalog} from './src/services/modelRouting';
import modelCatalog from './src/services/modelCatalogFixture.json';
window.picker={saveModelSelection,consumeNextModel,endChatModelScope,loadModelCatalog};
if(location.search==='?reply')selectConversationProvider('codex');
import {ChatHistory} from './src/components/panels/ChatHistory';
import {CommandWorkspace} from './src/components/panels/CommandWorkspace';
import {ChatPanel} from './src/components/panels/ChatPanel';
import {VisionReview} from './src/components/panels/VisionReview';
import {answerCoding,proposeCoding,codingPending} from './src/services/chatCoding';
window.coding={answerCoding,proposeCoding,codingPending};
import './src/components/panels/activityDeck.css';
import './src/styles.css';
window.calls=[];window.pendingLoads={};window.replies={};window.opened=0;
const summaries=['first','second'].map(id=>({id,title:id+' chat',summary:'',createdAt:'2026-12-07T12:00:00Z',updatedAt:'2026-12-07T12:00:00Z',messageCount:1,legacy:false,vaultPath:null}));
window.__TAURI_INTERNALS__={transformCallback:()=>1,unregisterCallback:()=>{},invoke:async(command,args)=>{
 window.calls.push({command,args});
 if(location.search==='?catalog'){
   if(command==='model_routes')return window.validCatalog?structuredClone(modelCatalog):{routes:[null],defaultCapability:'PRIMARY'};
   if(command==='save_model_selection'&&args.scope==='chat'&&window.blockModelSave)
     await new Promise(resolve=>window.finishModelSave=resolve);
 }
 if(command==='load_persisted_state'&&location.search.startsWith('?boot')){
   const reads=window.calls.filter(c=>c.command===command).length;
   if(reads<=(location.search==='?boot-lock'?2:1))throw Error('synthetic database busy');
   return {settings:{projectsRootPath:'fixture',voicePreferences:JSON.stringify({briefOnOpen:false})},
     toolStates:[],conversationId:'second',conversation:[{id:'saved',role:'assistant',content:'Restored after read.',timestamp:'Now'}],hasConversations:true};
 }
 if(location.search==='?reply'){
   if(command==='conversation_feedback')return null;
   if(command==='append_conversation_messages'){
     if(window.waitSave&&args.messages[0].role==='assistant')await new Promise(r=>window.saveDone=r);
     if(window.failSave)throw Error('synthetic disk failure');
     if(window.failNextReply && args.messages[0].role==='assistant'){
       window.failNextReply=false;
       window.retryId=args.messages[0].id;
       throw Error('synthetic busy database');
     }
     window.syntheticHistory[args.conversationId].push(...args.messages);return null;
   }
   if(command==='send_assistant_message')return new Promise((resolve,reject)=>{
     window.write={resolve,reject,delta:text=>args.onEvent.onmessage({kind:'delta',text}),progress:message=>args.onEvent.onmessage({kind:'progress',message})};
   });
 }
 if(command==='prepare_delegation_run')return {id:'fixture-'+args.request.projectId,expiresAt:Date.now()/1000+300};
 if(command==='start_delegation_run')return {id:'synthetic-run'};
 if(command==='list_delegation_runs')return [{id:'synthetic-run',phase:window.fakePhase,projectName:'Garden',changedFiles:['guide.md'],checkpoint:'Inspect the guide.'}];
 if(command==='prepare_delegation_resume'){
   if(window.fakeStage===2)throw Error('No more revisions');
   return {id:'continuation-'+(++window.fakeStage),expiresAt:Date.now()/1000+300};
 }
 if(command==='resume_delegation_run')return {id:'synthetic-run'};
 if(command==='fetch_delegation_review')return {availableChecks:[{id:'examples',label:'Examples'}]};
 if(command==='run_delegation_check')return {checkName:'examples',exitCode:1};
 if(command==='vision_report')return {weeklyEnabled:false,score:null,expectations:[{id:'delivery',statement:'Start the day with a useful brief',source:'Test conversation',kevinSaid:'I want a brief I can trust.',saidOn:'December 1',status:'proposed',checks:[{id:'brief.delivered',passed:2,total:3}]}]};
 if(command==='vision_proposals')return ['Name the decision first','Keep the deadline in view','Show the evidence'].map((title,i)=>({id:i+1,kind:'instruction',skill:'opening-brief',title,detail:'Give the practical reason.',expectation:'delivery',status:i===0?'proposed':'accepted',outsideGuidanceWindow:i===2}));
 if(command==='append_conversation_messages'&&window.failSave)throw Error('synthetic storage failure');
 if(command==='load_persisted_state')return {settings:{voicePreferences:JSON.stringify({briefOnOpen:false})},toolStates:[],conversationId:null,conversation:[],hasConversations:true};
 if(command==='begin_operator_session')return {currentStartedAt:'2026-12-07T12:00:00Z',previousStartedAt:null};
 if(command==='scan_tracked_projects')return {projects:[],warnings:[]};
 if(command==='list_conversations')return summaries;
 if(command==='model_routes')return {routes:[],defaultCapability:'test'};
 if(command==='load_conversation'&&window.syntheticHistory)return window.syntheticHistory[args.id];
 if(command==='load_conversation')return new Promise((resolve,reject)=>{window.pendingLoads[args.id]={resolve,reject};});
 if(command==='plugin:event|listen')return 1;
 if(['save_settings','save_tool_states','briefing_revoke_scope','plugin:event|unlisten'].includes(command))return null;
 return [];
}};
function App(){
 const data=useDashboardData();window.dashboard=data;
 const [historyOpen,setHistoryOpen]=useState(!location.search);
 const [project,setProject]=useState(false);window.setProject=setProject;
 const chats={session:data.chatSession,onNew:data.newChat,onOpen:data.openChat,onRename:data.renameChat,onDelete:data.deleteChat};
 return <main style={{maxWidth:700,margin:'32px auto',padding:20,height:600,display:'flex',flexDirection:'column'}}>
  <p data-testid="ready">{data.settingsReady?'ready':'loading'}</p>
  <p data-testid="selected">{data.chatSession.id}</p>
  <p data-testid="message">{data.chat.map(m=>m.content).join(' ')}</p>
  <button onClick={()=>setHistoryOpen(true)}>Open chat history</button>
  <CommandWorkspace chats={chats} disabled={!data.settingsReady} projects={[]} onAllProjects={()=>{}} onProject={()=>{}} onConversation={()=>window.dispatchEvent(new Event('olympus:focus-console'))}/>
  <ChatPanel chats={chats} messages={data.chat} unsavedReplies={data.unsavedReplies} pending={data.chatPending} progress={data.chatProgress} onStop={data.cancelChat} error={data.chatError} replyTarget={data.replyTarget} dismissReply={data.dismissReply} retryStartup={data.retryStartup} voiceSettingsReady={data.settingsReady} onSendMessage={()=>{}} companion collapseLabel={project?"Back to projects":undefined} layout={project?"compact":"expanded"} onNewBriefing={async()=>{}}/>
  {historyOpen&&<ChatHistory chats={{session:data.chatSession,onNew:data.newChat,onOpen:data.openChat,onRename:data.renameChat,onDelete:data.deleteChat}} disabled={false} onClose={()=>setHistoryOpen(false)} onOpened={()=>{window.opened++;setHistoryOpen(false);}}/>}
 </main>;
}
createRoot(document.getElementById('root')).render(location.search==='?review'?<main style={{width:370,margin:'20px auto',maxHeight:'90vh',overflow:'auto',background:'#101b24',color:'white',padding:12}}><VisionReview/></main>:<App/>);
`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, format: 'esm', outfile: resolve(root, 'app.js'), jsx: 'automatic', define: { 'import.meta.env': '{"DEV":false}' }, loader: { '.woff2': 'file', '.woff': 'file', '.png': 'file' }, logLevel: 'warning' });
await writeFile(resolve(root, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body><div id="root"></div><script type="module" src="app.js"></script></body></html>');
const server = createServer(async (req, res) => {
  try {
    const path = resolve(root, '.' + new URL(req.url, 'http://local').pathname.replace(/\/$/, '/index.html'));
    if (!path.startsWith(root + sep)) throw Error();
    res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' })[extname(path)] || 'application/octet-stream');
    res.end(await readFile(path));
  } catch { res.statusCode = 404; res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') console.error(message.text()); });
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.addInitScript(() => { window.__TAURI_INTERNALS__ = {}; });
  await page.goto('http://127.0.0.1:' + server.address().port);
  try { await page.waitForFunction(() => window.dashboard?.settingsReady && window.calls.some(c => c.command === 'save_settings')); }
  catch (error) { console.error(await page.evaluate(() => ({ calls: window.calls, error: window.dashboard?.chatError, ready: window.dashboard?.settingsReady })), errors); throw error; }
  assert.deepEqual(await page.evaluate(()=>Object.keys(window.calls.find(c=>c.command==='save_settings').args.settings)),['projectsRootPath']);
  await page.getByRole('button', { name: /^first chat/ }).click();
  await page.waitForFunction(() => window.pendingLoads.first);
  await page.getByRole('button', { name: /^second chat/ }).click();
  await page.waitForFunction(() => window.pendingLoads.second);
  await page.evaluate(() => window.pendingLoads.second.resolve([{ id: 'm2', role: 'assistant', content: 'Second chat remains selected.', timestamp: 'Now' }]));
  await page.waitForFunction(() => window.dashboard.chatSession.id === 'second');
  await page.evaluate(() => window.pendingLoads.first.resolve([{ id: 'm1', role: 'assistant', content: 'Old slow result.', timestamp: 'Now' }]));
  await page.evaluate(() => new Promise(requestAnimationFrame));
  assert.equal(await page.getByTestId('selected').textContent(), 'second');
  assert.equal(await page.getByTestId('message').textContent(), 'Second chat remains selected.');
  assert.equal(await page.evaluate(() => window.opened), 1, 'superseded loads must not report a successful open to the view');
  await page.getByRole('button', { name: 'Open chat history', exact: true }).click();
  await page.getByRole('button', { name: /^first chat/ }).click();
  await page.getByRole('button', { name: /^second chat/ }).click();
  await page.evaluate(() => window.pendingLoads.first.resolve([{ id: 'late', role: 'assistant', content: 'Abandoned after reselecting current.', timestamp: 'Now' }]));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.getByTestId('selected').textContent(), 'second', 'reselecting the current chat cancels an earlier pending open');
  const workspace = page.getByRole('navigation', {name:'Workspace'});
  const input = page.getByRole('textbox', {name:'Command to Olympus'});
  assert.equal(await workspace.getByRole('button',{name:'Resume second chat'}).getAttribute('aria-current'),'true');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('olympus:focus-console', {detail:{prompt:'Private draft',context:'Project context',label:'Project A'}})));
  await page.waitForFunction(() => document.querySelector('#olympus-console-input').value === 'Private draft');
  await page.evaluate(() => { window.pendingLoads = {}; });
  await workspace.getByRole('button',{name:'Resume first chat'}).click();
  await page.waitForFunction(() => window.pendingLoads.first);
  await page.evaluate(() => window.pendingLoads.first.resolve([]));
  await page.waitForFunction(() => window.dashboard.chatSession.id === 'first');
  assert.equal(await input.inputValue(),'');
  assert.equal(await page.getByText('Project A',{exact:true}).count(),0);
  await input.fill('First draft');
  await workspace.getByRole('button',{name:'Resume second chat'}).click();
  await page.waitForFunction(() => window.pendingLoads.second);
  await page.evaluate(() => window.pendingLoads.second.resolve([]));
  await page.waitForFunction(() => window.dashboard.chatSession.id === 'second');
  assert.equal(await input.inputValue(),'Private draft');
  assert.match(await page.locator('.command-console').innerText(),/Project A/);
  await workspace.getByRole('button',{name:'New chat'}).click();
  assert.equal(await input.inputValue(),'');
  await input.fill('Idea before first send');
  await page.evaluate(() => { window.calls = []; window.dashboard.newChat(true); });
  await page.waitForFunction(() => window.dashboard.chatSession.temporary);
  await page.evaluate(()=>window.dashboard.sendChatMessage('Accept the proposals'));
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='decide_pending_review'||c.command==='vision_proposals')),false);
  await input.fill('Do not keep this');
  await workspace.getByRole('button',{name:'New chat'}).click();
  // The standalone hook harness lacks the full dashboard's sized right column.
  await page.addStyleTag({content:'.command-console {position:fixed!important;inset:40px 20px auto auto!important;width:380px!important;height:700px!important;z-index:10}'});
  await page.locator('.command-console').getByRole('button',{name:'Chats',exact:true}).click();
  const localDrafts = page.locator('.command-console').getByRole('button',{name:/^Resume unsent draft/});
  assert.equal(await localDrafts.count(),1,'a new conversation can resume its first message, a temporary one cannot');
  await localDrafts.click();
  assert.equal(await input.inputValue(),'Idea before first send');
  assert.equal(await page.locator('.console-project-context').count(),0);
  assert.equal(await page.evaluate(() => JSON.stringify(window.calls).includes('Idea before first send')),false);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(() => window.calls.filter(c => ['save_settings', 'save_tool_states'].includes(c.command)).length), 0, 'conversation-only updates must not write preferences');
  await page.evaluate(() => window.dashboard.updateVoicePreferences({ briefOnOpen: true }));
  await page.waitForFunction(() => window.calls.some(c => c.command === 'save_settings' && JSON.parse(c.args.settings.voicePreferences).briefOnOpen === true));
  assert.deepEqual(errors, []);
  await page.getByRole('button', { name: 'Open chat history', exact: true }).click();
  await page.screenshot({ path: resolve(root, 'chat-history.png') });
  const timing=await page.evaluate(async()=>{
    const make=id=>Array.from({length:240},(_,i)=>({
      id:id+'-'+i,role:i%2?'assistant':'user',timestamp:'09:30',at:'2026-12-08T09:30:00Z',
      content:i%2?'**Workshop '+i+'**\n\nThe lab would let us watch six independent attempts.\n\n- Look for where people pause.\n- Save the explanation for later.\n\nWhat would change your mind?':'Which test matters most for workshop '+i+'?'
    }));
    window.syntheticHistory={first:make('first'),second:make('second')};
    const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const samples=[];
    for(const id of ['first','second','first','second','first']){
      const start=performance.now();
      const result=await window.dashboard.openChat(id,id+' chat');
      await frames();
      if(result!==null||window.dashboard.chatSession.id!==id)throw Error('Switch failed');
      const bubbles=document.querySelectorAll('.command-console .conversation-bubble');
      samples.push({ms:Math.round(performance.now()-start),rendered:bubbles.length});
    }
    return samples;
  });
  console.log('Synthetic 240-message chat, selection through two animation frames',timing);
  await writeFile(resolve(root,'large-chats.json'),JSON.stringify(timing));
  assert.equal(await page.evaluate(()=>window.dashboard.chat.length),240,'full chat remains available to the hook');
  assert(timing.every(row=>row.rendered>0&&row.rendered<=80),'switching must not mount the full long transcript');
  const viewport=page.locator('.command-console .console-viewport');
  const earlier=viewport.getByRole('button',{name:/Load earlier/});
  await viewport.evaluate(e=>{e.scrollTop=0;e.dispatchEvent(new Event('scroll'))});
  await earlier.click();
  assert.equal(await viewport.locator('.conversation-bubble').count(),timing.at(-1).rendered+40);
  assert(await viewport.evaluate(e=>e.scrollTop>0),'the reading position stays with the previous messages');
  while(await earlier.count())await earlier.click();
  assert.equal(await viewport.locator('.conversation-bubble').count(),240);
  const binding=await page.evaluate(async()=>{
    const {proposeCoding,answerCoding,codingPending}=window.coding;
    const req={projectId:'garden',projectName:'Garden',task:'Check the guide'};
    const timers=[];
    const originalTimer=window.setTimeout;
    window.setTimeout=(callback,delay,...rest)=>delay===5000?timers.push(callback):originalTimer(callback,delay,...rest);
    window.fakeStage=0;
    const advance=async phase=>{
      window.fakePhase=phase;
      if(timers.length!==1)throw Error('Expected one waiting run');
      timers.shift()();
      await new Promise(r=>originalTimer(r,0));
    };
    let sequence=0;
    const replies=[];
    const say=async content=>{
      const msg={content,id:'offer-'+(++sequence),role:'assistant'};
      replies.push(msg);return msg;
    };
    const offer=await proposeCoding('chat-a',req,say);
    const starts=()=>window.calls.filter(c=>c.command==='start_delegation_run').map(c=>c.args.request.proposalId);
    if(!codingPending('chat-a')||codingPending('chat-b'))throw Error('Approval escaped its chat');
    await answerCoding('chat-b','approve',offer,say);
    const fresh=await answerCoding('chat-a','approve',{...offer,id:'different'},say);
    if(starts().length)throw Error('Stale approval started work');
    await proposeCoding('chat-b',{...req,projectId:'walks'},say);
    await answerCoding('chat-a','approve',fresh,say);
    await answerCoding('chat-a','approve',fresh,say);
    await answerCoding('chat-b','cancel',offer,say);
    await advance('waiting');
    const plan=replies.at(-1);
    if(!plan.content.includes('Inspect the guide.')||!codingPending('chat-a'))throw Error('No build proposal');
    await answerCoding('chat-b','approve',plan,say);
    if(window.calls.some(c=>c.command==='resume_delegation_run'))throw Error('Build crossed chats');
    await answerCoding('chat-a','approve',plan,say);
    await advance('awaiting_review');
    const revision=replies.at(-1);
    if(!revision.content.includes('Examples failed')||!codingPending('chat-a'))throw Error('No revision offered: '+revision.content);
    await answerCoding('chat-a','approve',revision,say);
    await advance('awaiting_review');
    window.setTimeout=originalTimer;
    if(codingPending('chat-a')||timers.length)throw Error('More than one revision offered');
    const resumed=window.calls.filter(c=>c.command==='resume_delegation_run').map(c=>c.args.request.proposalId);
    return [starts(),codingPending('chat-b'),resumed];
  });
  assert.deepEqual(binding,[['fixture-garden'],false,['continuation-1','continuation-2']]);
  await page.evaluate(async()=>{window.failSave=true; await window.dashboard.sendChatMessage('Accept the proposals');window.failSave=false});
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c.command==='decide_pending_review')),false);
  await page.evaluate(()=>window.dashboard.sendChatMessage('Accept the proposals and approve the expectations'));
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.command==='decide_pending_review').map(c=>c.args)),[{accept:true,proposalIds:[1],expectationIds:['delivery']}]);
  await page.goto('http://127.0.0.1:'+server.address().port+'/?reply');
  await page.evaluate(()=>{
    const main=document.querySelector('main');
    main.className='app-shell mode-command';
    main.dataset.chatLayout='expanded';
  });
  await page.addStyleTag({content:'main > :not(.command-console){display:none !important} main{height:calc(100vh - 96px) !important} main>.command-console{height:100%;width:100%;max-height:none;flex:1}'});
  await page.waitForFunction(()=>window.dashboard?.settingsReady);
  await page.evaluate(async()=>{
    window.syntheticHistory={first:[],second:[{id:'safe',role:'assistant',content:'Second chat only.',timestamp:'Now'}]};
    await window.dashboard.openChat('first','first chat');
  });
  await page.setViewportSize({width:1440,height:960});
  await page.locator('.command-console').evaluate(el=>{
    const nav=document.createElement('div');nav.className='olympus-armory';el.parentNode.append(nav);
  });
  const wide=page.getByRole('button',{name:'Wide conversation'});
  await wide.click({timeout:3000});
  await page.waitForSelector('.command-console[data-wide-chat]',{timeout:3000});
  await page.evaluate(()=>window.setProject(true));
  await page.waitForSelector('.command-console:not([data-wide-chat])',{timeout:3000});
  await page.evaluate(()=>window.setProject(false));
  await page.waitForSelector('.command-console[data-wide-chat]',{timeout:3000});
  await page.getByRole('textbox',{name:'Command to Olympus'}).press('Escape');
  assert.equal(await page.locator('.command-console[data-wide-chat]').count(),0);
  const startTurn=async()=>{
    await page.evaluate(()=>{window.write=null;void window.dashboard.sendChatMessage('Suggest one simple morning routine.');});
    await page.waitForFunction(()=>window.write,{},{timeout:3000});
    const status=page.locator('.console-inspection-status');
    const stop=page.locator('.console-workspace-header').getByRole('button',{name:'Stop',exact:true});
    await stop.waitFor({timeout:3000});
    assert.equal(await page.getByRole('button',{name:'Stop',exact:true}).count(),1);
    assert.equal(await page.locator('.console-stream').count(),0);
    await page.evaluate(()=>window.write.progress('Summarizing earlier turns for this reply…'));
    await status.getByText(/Summarizing/).waitFor({timeout:3000});
    await page.evaluate(()=>window.write.delta('First chat private text.'));
    await page.locator('.console-stream').getByText('First chat private text.').waitFor({timeout:3000});
    assert.equal(await status.count(),0);
    assert.match(await page.locator('.console-status:visible').innerText(),/RESPONDING/);
    assert(await stop.isVisible());
  };
  const switchToSecond=async()=>{
    assert.equal(await page.evaluate(()=>window.dashboard.openChat('second','second chat')),null);
    await page.waitForFunction(()=>window.dashboard.chatSession.id==='second');
    assert.equal(await page.locator('.console-stream').count(),0);
    assert.doesNotMatch(await page.locator('body').innerText(),/First chat private text/);
    assert.match(await page.evaluate(()=>window.dashboard.deleteChat('first').catch(e=>e.message)),/reply/i);
  };
  const finishTurn=()=>page.evaluate(()=>window.write.resolve({content:'First chat completed.',model:'fixture',research:[]}));
  await startTurn();
  await page.locator('main').screenshot({path:resolve(root,'streaming.png')});
  await switchToSecond();
  await page.evaluate(()=>window.write.delta('More private text.'));
  await page.getByText('Second chat only.',{exact:true}).filter({visible:true}).first().waitFor({timeout:3000});
  await page.getByRole('button',{name:'Open reply'}).waitFor({timeout:2500});
  await finishTurn();
  await page.waitForFunction(()=>!window.dashboard.chatPending);
  assert.equal(await page.getByTestId('message').innerText(),'Second chat only.');
  await page.screenshot({path:resolve(root,'other-chat.png')});
  await page.getByRole('button',{name:'Open reply'}).click();
  await page.waitForFunction(()=>window.dashboard.chatSession.id==='first');
  assert.match(await page.getByTestId('message').innerText(),/First chat completed/);
  await startTurn();await switchToSecond();
  await page.evaluate(()=>window.waitSave=true);await finishTurn();
  await page.waitForFunction(()=>window.saveDone);
  await page.evaluate(()=>window.dashboard.openChat('first','first chat'));
  await page.locator('.console-inspection-status').getByText('Saving reply…').waitFor({timeout:3000});
  assert.equal(await page.locator('.console-stream').count(),0);
  assert.equal(await page.getByRole('button',{name:'Stop',exact:true}).count(),0);
  await page.locator('main').screenshot({path:resolve(root,'saving.png')});
  await page.evaluate(()=>{window.waitSave=false;window.saveDone();});
  await page.waitForFunction(()=>!window.dashboard.chatPending);
  assert.equal(await page.evaluate(()=>window.dashboard.chat.filter(m=>m.content==='First chat completed.').length),2);
  await startTurn(); await switchToSecond();
  await page.evaluate(()=>window.write.reject(Error('First chat error')));
  await page.waitForFunction(()=>!window.dashboard.chatPending);
  assert.equal(await page.getByTestId('message').innerText(),'Second chat only.');
  assert.doesNotMatch(await page.locator('body').innerText(),/First chat error|First chat private/);
  await page.getByRole('button',{name:'Open reply'}).click();
  await page.waitForFunction(()=>window.dashboard.chatSession.id==='first');
  assert.match(await page.getByTestId('message').innerText(),/First chat private text/);
  assert.equal(await page.evaluate(()=>window.syntheticHistory.second.length),1);
  await startTurn();await switchToSecond();
  await page.evaluate(()=>{window.failSave=true;window.write.resolve({content:'Keep this copy private.',model:'fixture',research:[]});});
  await page.waitForFunction(()=>!window.dashboard.chatPending);
  await page.getByText(/couldn't save the reply/).waitFor({timeout:2500});
  assert.equal(await page.getByRole('button',{name:'Open reply'}).count(),0);
  assert.equal(await page.evaluate(()=>window.syntheticHistory.second.length),1);
  const recovery=page.getByRole('article',{name:'Unsaved reply'});
  assert.doesNotMatch(await page.locator('body').innerText(),/Keep this copy private/);
  await page.evaluate(()=>window.failSave=false);
  await page.getByRole('button',{name:'Open chat',exact:true}).click();
  await recovery.waitFor({timeout:3000});
  assert.match(await recovery.innerText(),/Keep this copy private/);
  await page.locator('main').screenshot({path:resolve(root,'recovery.png')});
  // Exercise rejection and completion without touching the system clipboard.
  await page.evaluate(()=>{
    window.writes=[];
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
      writeText:async text=>{
        window.writes.push(text);
        if (window.writes.length===1) throw Error("synthetic clipboard denial");
        await new Promise(resolve=>window.finishCopy=resolve);
      }
    }});
  });
  const copy=recovery.getByRole('button',{name:'Copy unsaved reply'});
  await copy.focus();
  await copy.press('Enter');
  await recovery.getByText(/Clipboard unavailable/).waitFor({timeout:3000});
  await page.emulateMedia({reducedMotion:'reduce'});
  await copy.click();
  await page.waitForFunction(()=>window.finishCopy);
  assert.match(await copy.innerText(),/Copying/);
  await copy.evaluate(el=>el.click());
  assert.deepEqual(await page.evaluate(()=>window.writes),['Keep this copy private.','Keep this copy private.']);
  await page.evaluate(()=>window.finishCopy());
  await recovery.getByText(/Copied\. This reply/).waitFor({timeout:3000});
  await page.waitForFunction(()=>document.querySelector('[aria-label="Copy unsaved reply"]')?.dataset.copy==='ready',null,{timeout:3500});
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.doesNotMatch(await page.getByTestId('message').innerText(),/Keep this copy private/);
  const sentBefore=await page.evaluate(()=>window.calls.filter(c=>c.command==='send_assistant_message').length);
  await startTurn();
  await page.evaluate(()=>window.failNextReply=true);
  await finishTurn();
  await page.waitForFunction(()=>!window.dashboard.chatPending);
  const counts=await page.evaluate(()=>[
    window.calls.filter(c=>c.command==='send_assistant_message').length,
    window.calls.filter(c=>c.command==='append_conversation_messages'&&c.args.messages[0].id===window.retryId).length,
    window.syntheticHistory.first.filter(m=>m.id===window.retryId).length
  ]);
  assert.deepEqual(counts,[sentBefore+1,2,1]);
  const laterTurn=await page.evaluate(()=>window.calls.filter(c=>c.command==='send_assistant_message').at(-1).args.history);
  assert.ok(Array.isArray(laterTurn) && laterTurn.length>0);
  assert.doesNotMatch(JSON.stringify(laterTurn),/Keep this copy private/);
  assert.equal(await recovery.count(),1);
  await page.evaluate(()=>window.dashboard.newChat(true));
  await page.waitForFunction(()=>window.dashboard.chatSession.temporary);
  assert.equal(await recovery.count(),0);
  assert.equal(await page.evaluate(()=>window.dashboard.unsavedReplies),undefined);
  await startTurn();
  assert.match(await page.evaluate(()=>window.dashboard.openChat('second','second chat')),/Wait/);
  await finishTurn();
  await page.waitForFunction(()=>!window.dashboard.chatPending);
  assert.equal(await page.evaluate(()=>window.syntheticHistory.second.length),1);
  console.log('PASS typed reply navigation, isolation, save race, partial failure');
  for(const scenario of ['boot','boot-lock']){
    await page.goto('http://127.0.0.1:'+server.address().port+'/?'+scenario);
    await page.evaluate(()=>{document.querySelector('main').className='app-shell mode-command';});
    await page.addStyleTag({content:'main > :not(.command-console){display:none !important} main{height:calc(100vh - 96px) !important} main>.command-console{height:100%;width:100%;max-height:none;flex:1}'});
    if(scenario==='boot-lock'){
      const retry=page.getByRole('button',{name:'Retry loading'});
      await retry.waitFor({timeout:3000});
      await page.evaluate(()=>window.dashboard.sendChatMessage('Do not send this before loading'));
      assert.equal(await page.evaluate(()=>window.calls.some(c=>['begin_operator_session','save_settings','save_tool_states','append_conversation_messages','send_assistant_message'].includes(c.command))),false);
      await retry.click();
    }
    await page.waitForFunction(()=>window.dashboard?.settingsReady);
    assert.equal(await page.getByTestId('message').innerText(),'Restored after read.');
    assert.equal(await page.evaluate(()=>window.dashboard.chatError),null);
    assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='begin_operator_session').length),1);
    assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.command==='load_persisted_state').length),scenario==='boot'?2:3);
    assert.equal(await page.evaluate(()=>window.calls.filter(c=>['save_settings','save_tool_states'].includes(c.command)).length),0);
  }
  console.log('PASS transient and manual database recovery without seed writes');
  await page.goto('http://127.0.0.1:'+server.address().port+'/?catalog');
  await page.waitForFunction(()=>window.dashboard?.settingsReady);
  await page.locator('.model-route-trigger').click({timeout:3000});
  const models=page.getByRole('dialog',{name:'Choose a model'});
  await models.getByText(/Model catalog unavailable/).waitFor({timeout:3000});
  await page.evaluate(()=>window.validCatalog=true);
  await models.getByRole('button',{name:'Retry'}).click();
  await models.getByText('Astra',{exact:true}).waitFor({timeout:3000});
  await page.evaluate(()=>{
    window.blockModelSave=true;
    window.saving=window.picker.saveModelSelection('DEEP_REASONING','chat').then(()=>false,()=>true);
  });
  await page.waitForFunction(()=>window.finishModelSave);
  await page.evaluate(()=>{window.dashboard.newChat();window.finishModelSave();});
  assert.equal(await page.evaluate(()=>window.saving),true);
  assert.equal(await page.evaluate(()=>window.picker.consumeNextModel()),'PRIMARY');
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.command==='save_model_selection').map(c=>c.args.scope)),['chat','next']);
  await page.evaluate(()=>window.validCatalog=false);
  assert.equal(await page.evaluate(()=>window.picker.loadModelCatalog().then(()=>false,()=>true)),true);
  assert.equal(await page.evaluate(()=>{try{window.picker.consumeNextModel();return false;}catch{return true;}}),true);
  console.log('PASS catalog failure, recovery, stale chat choice and invalidation');
  await page.goto('http://127.0.0.1:'+server.address().port+'/?review');
  await page.getByText('Older accepted instructions (1)').click();
  await page.getByText('Start the day with a useful brief',{exact:true}).click();
  await page.getByText('Requested briefs saved to chat').waitFor();
  assert.match(await page.locator('main').innerText(),/Show the evidence/);
  assert.equal(await page.getByRole('button',{name:'Off'}).count(),1);
  assert.equal(await page.getByRole('button',{name:'Accept and apply'}).count(),1);
  const activityReads=['plugin:event|listen','agent_usage','skill_catalog','list_skill_runs'];
  assert.deepEqual((await page.evaluate(()=>window.calls.map(c=>c.command))).filter(name=>!activityReads.includes(name)),['vision_report','vision_proposals']);
  for(const height of [720,960]){
    await page.setViewportSize({width:1280,height});
    assert(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.locator('main').screenshot({path:resolve(root,'review-'+height+'.png')});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS actual dashboard hook: latest chat wins, conversation changes do not save preferences, changed preferences do save');
} finally { await browser.close(); await new Promise(r => server.close(r)); }
