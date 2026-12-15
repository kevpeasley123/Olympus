// Command, real controls and IPC client. Synthetic catalog and replies, no provider.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const base=process.argv[2]??'http://127.0.0.1:31432';
const out='output/armory-teach';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']});
try {
for(const [width,height,reduce] of [[1440,960,false],[1280,720,true]]){
 const page=await browser.newPage({viewport:{width,height},reducedMotion:reduce?'reduce':'no-preference'});
 page.setDefaultTimeout(6000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 await page.goto(base+'/harness/command-agent-harness.html?flagship&workspace&scenario=idle&armory-demo');
 await page.waitForSelector('html[data-visual-ready]',{timeout:75000});
 const btn=name=>page.getByRole('button',{name,exact:true});
 const dialog=page.getByRole('dialog').last();
 const capture=async name=>{
   await page.evaluate(()=>document.fonts.ready);
   await page.waitForTimeout(360);
   assert(await dialog.evaluate(el=>{
     const r=el.getBoundingClientRect();
     return r.left>=-1&&r.top>=-1&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&
      [...el.querySelectorAll('.resource-form,.armory-dialog-body')].every(n=>n.scrollWidth<=n.clientWidth+2);
   }),name+' fits');
   await page.screenshot({path:out+'/'+name+'-'+width+'.png'});
 };
 const method='Start with a familiar object. Change one variable at a time and end with what the viewer should notice.';
 const reply="Notes for a private project.\n\n"+method+"\n\nPersonal details stay here.";
 await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('fixture:conversation-reply',{detail})),reply);
 const action=page.locator('[data-message-id="incoming-0"]').getByRole('button',{name:'Save to Armory'});
 await action.click();
 const answers=async()=>page.evaluate(async()=> (await import('/src/services/resourceIntake.ts')).resourceSkills());
 const instructions=dialog.getByLabel('Reusable instructions',{exact:true});
 assert.equal(await instructions.inputValue(),'');
 assert.equal(await dialog.getByLabel('Example requests').inputValue(),'');
 await dialog.getByLabel('Skill name',{exact:true}).fill('Never save');
 await page.keyboard.press('Escape');
 assert.deepEqual(await answers(),[]);
 await action.click();
 assert.equal(await dialog.getByLabel('Skill name',{exact:true}).inputValue(),'');
 await dialog.getByLabel('Skill name',{exact:true}).fill('Show one change');
 const original=dialog.getByLabel('Working copy of the reply',{exact:true});
 const pt=await original.boundingBox();
 await page.mouse.move(pt.x+12,pt.y+22);await page.mouse.down();
 await page.mouse.move(pt.x+134,pt.y+22,{steps:10});await page.mouse.up();
 const piece=await original.evaluate(t=>t.value.slice(t.selectionStart,t.selectionEnd).trim());
 assert(piece.length>3);
 await btn("Use selected text").click();
 assert.equal(await instructions.inputValue(),piece);
 await instructions.fill('');
 await original.focus();
 await original.press('Control+Home');
 await original.press('ArrowDown');
 await original.press('ArrowDown');
 await original.press('Control+Shift+ArrowDown');
 await page.waitForFunction(method=>{
   const t=document.querySelector('.method-source textarea');
   return t.value.slice(t.selectionStart,t.selectionEnd).trim()===method;
 },method,{timeout:3000});
 await btn('Use selected text').click();
 assert.equal(await instructions.inputValue(),method);
 assert(await btn('Save skill').isDisabled());
 await dialog.getByLabel('Example requests').fill('Make a 3D explainer of an unfamiliar process');
 await dialog.getByLabel('Preferred output').selectOption('scene');
 await capture('draft');
 assert(await dialog.evaluate(d=>{
   const note=d.querySelector('.method-fields > small');
   return note.getBoundingClientRect().bottom<=d.querySelector('footer').getBoundingClientRect().top+1;
 }),'The per-request approval note must be readable above the footer.');
 await btn('Save skill').click();
 await dialog.waitFor({state:'hidden'});
 const items=await answers();
 assert.equal(items.length,1);
 assert.equal(items[0].instructions,method);
 assert.equal(items[0].profile.output,'scene');
 assert(!JSON.stringify(items).includes('private project'));
 await page.getByText('Saved Show one change in the Armory.',{exact:true}).waitFor();
 await page.screenshot({path:out+'/saved-'+width+'.png'});
 await action.click();
 await page.getByRole('radio',{name:'Program reference'}).check();
 await dialog.getByLabel('Program name',{exact:true}).fill('Motion studio');
 await dialog.getByLabel('Example requests').fill('Visualize a rotating object');
 await dialog.getByLabel('Program notes',{exact:true}).fill('A program I may want to try.');
 assert(await btn('Save reference').isDisabled());
 await dialog.getByLabel('Source reference',{exact:true}).fill('https://example.invalid/studio');
 await btn('Save reference').click();
 await dialog.waitFor({state:'hidden'});
 assert.equal((await answers())[1].profile.kind,'program');
 const picker=page.getByRole('button',{name:/Choose model:/}).first();
 await picker.click();
 const subscription=page.getByRole('radiogroup',{name:'Subscription models'});
 await subscription.getByRole('radio',{name:/Codex · Astra 6.3/}).click();
 await page.getByRole('button',{name:/Choose model: Astra 6.3/}).waitFor();
 await picker.click();
 await subscription.getByRole('radio',{name:/Codex · Astra 6.3/,checked:true}).waitFor();
 await page.screenshot({path:out+'/models-'+width+'.png'});
 await page.keyboard.press("Escape");
 // Real chat client and approval UI. IPC is intercepted in the fixture.
 const start=async(provider,temporary=false)=>page.evaluate(async({provider,temporary})=>{
   const {requestAssistantReply}=await import('/src/services/assistant.ts');
   window.calls??=[];
   if(!window.listening){
    window.listening=true;
    window.addEventListener('fixture:dispatch',e=>window.calls.push(e.detail));
   }
   window.result=null;
   const engineChoice=provider==="codex"?(await import('/src/services/conversationProvider.ts')).conversationChoiceSnapshot():{provider,claudeModel:'fixture-model'};
   window.pending=requestAssistantReply([{id:'task',role:'user',content:'Make a 3D explainer of a lunar orbit.',timestamp:'Now'}],{},[],undefined,
     {engineChoice,temporary,voiceDepth:'SHORT',requestId:'turn-'+provider})
      .then(result=>{window.result=result;return result},e=>({error:String(e)}));
 },{provider,temporary});
 const finish=()=>page.evaluate(()=>window.pending);
 const calls=()=>page.evaluate(()=>window.calls);
 await start('codex');
 await btn('Use Show one change for this request').waitFor();
 assert.deepEqual(await calls(),[]);
 await btn('Cancel request').click();
 assert.match((await finish()).error,/cancelled/i);
 assert.deepEqual(await calls(),[]);
 await start('claude-code');
 await btn('Continue without a skill').click();
 assert.equal((await finish()).voice.spokenResponse,"Here's why this changes the orbit.");
 assert.equal((await calls())[0].skillApprovalId,null);
 assert.equal((await calls())[0].claudeModel,"fixture-model");
 await start('codex');
 await dialog.getByText(/codex \/ gpt-6.3-astra/).waitFor();
 // A selection change while reviewing cannot redirect this approval.
 await page.evaluate(async()=>(await import('/src/services/conversationProvider.ts')).selectConversationProvider('codex',undefined,'gpt-6.1-sol'));
 await btn('Use Show one change for this request').click();
 const approved=await finish();
 assert.equal(approved.voice.spokenResponse,"Here's why this changes the orbit.");
 assert.equal((await calls())[1].skillApprovalId,'fixture');
 assert.equal((await calls())[1].conversationProvider,'codex');
 assert.equal((await calls())[1].codexModel,'gpt-6.3-astra');
 assert(!JSON.stringify(await calls()).includes(method),'no instruction body supplied by frontend');
 await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('fixture:conversation-reply',{detail})),approved.content);
 await btn('Preview 3D explainer').last().click();
 await btn('Play').waitFor({timeout:30000});
 await btn('Close preview').click();
 await start('codex',true);
 await finish();
 assert.equal((await calls()).length,3);
 assert.equal((await calls())[2].skillApprovalId,undefined);
 assert.equal((await calls())[2].temporary,true);
 assert.equal((await calls())[2].codexModel,'gpt-6.1-sol');
 const speech=await page.evaluate(async()=>{
   const {spokenExcerpt}=await import('/src/services/assistant.ts');
   return ["The orbit changes.\n\n```olympus-scene\n{\"radius\":4", "```olympus-table\n{\"columns\":[]}\n```",
      "Here's a draft.\n~~~olympus-table\n{data}\n~~~","Before.\n```js\nconst a=1;\n```\nAfter."].map(t=>spokenExcerpt(t,'SHORT'));
 });
 assert.equal(speech[0],"The orbit changes.");
 assert(!speech[1].includes('columns')&&speech[1].length>0);
 assert.equal(speech[2],"Here's a draft.");
 assert.equal(speech[3],"Before. After.");
 await page.goto(base+'/harness/command-agent-harness.html?flagship&workspace&scenario=idle&armory-demo&temporary-demo');
 await page.waitForSelector('html[data-visual-ready]',{timeout:75000});
 await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('fixture:conversation-reply',{detail})),reply);
 await page.locator('[data-message-id="incoming-0"]').waitFor();
 assert.equal(await btn('Save to Armory').count(),0);
 assert.deepEqual(errors,[]);
 await page.close();
 console.log('PASS from saved reply to a reusable method or program at '+width);
}
}finally{await browser.close()}
