// Command, real controls and IPC client. Synthetic catalog and replies, no provider.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const base=process.argv[2]??'http://127.0.0.1:31432';
const out='output/armory-guides';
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

 const scene=width===1440;
 const path=scene?'docs/examples/show-the-mechanism/SKILL.md':'docs/examples/decision-table/SKILL.md';
 const text=await readFile(path,'utf8');
 const name=scene?'Show the mechanism':'From options to a decision';
 const title=scene?'Why a gap stops the signal':'How to test a workshop idea';
 await btn('Armory').first().click();
 const fullName=page.locator('.armory-pane .deck-idle-row strong').filter({hasText:'Hephaestus'}).first();
 await fullName.waitFor();
 assert(await fullName.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Agent name clipped');
 await page.locator('.armory-resource-drawer summary').click();
 await btn('Add skill').click();
 const instructions=page.getByLabel('Instructions',{exact:true});
 await instructions.fill(text);
 const output=page.getByLabel('Preferred output');
 assert.equal(await output.inputValue(),'');
 await btn('Use file details').click();
 assert.equal(await page.getByLabel('Skill name',{exact:true}).inputValue(),name);
 assert.equal(await output.inputValue(),'');
 await btn('Preview worked example').click();
 await dialog.getByRole('button',{name:'Close preview'}).waitFor();
 if(scene){
   await btn('Play').waitFor();
   await page.getByLabel('Video time').fill('4.6');
 }else await dialog.getByRole('heading',{name:title,exact:true}).waitFor();
 await capture('example');
 const files=[];
 await page.exposeFunction('recordExample',data=>files.push(data));
 await page.evaluate(()=>window.addEventListener('fixture:export',e=>window.recordExample(e.detail)));
 if(scene){
   await btn('Prepare video').click();
   await btn('Save WebM').waitFor({timeout:90000});
   assert.deepEqual(files,[]);
   await btn('Save WebM').click();
   await dialog.getByText('Saved a new file.',{exact:true}).waitFor();
   const bytes=Buffer.from(files[0].payload,'base64');
   assert.equal(bytes.readUInt32BE(0),0x1a45dfa3);
   assert(bytes.length>10000);
   await writeFile(out+'/Signal.webm',bytes);
 }else{
   await btn('Save CSV').click();
   await dialog.getByText('Save cancelled.',{exact:true}).waitFor();
   assert.equal(files[0].kind,'table');
   assert(files[0].payload.includes('Hands-on rehearsal'));
   await writeFile(out+'/Workshop.csv',files[0].payload);
 }
 await btn('Close preview').click();
 assert.equal(await output.inputValue(),'');
 await btn('Use this format').click();
 assert.equal(await output.inputValue(),scene?'scene':'table');
 assert.equal((await instructions.inputValue()).trim(),text.replaceAll('\r','').trim());
 await capture('choose');
 assert(await dialog.evaluate(d=>d.querySelector('.resource-notice').getBoundingClientRect().bottom<=d.querySelector('footer').getBoundingClientRect().top),'Review notice must be readable above Save');
 await dialog.getByRole('button',{name:'Add skill',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 await page.locator('.armory-pane-row').filter({hasText:name}).click();
 await btn('Preview worked example').click();
 if(scene)await btn('Play').waitFor();
 else await dialog.getByRole('heading',{name:title,exact:true}).waitFor();
 await btn('Close preview').click();
 await capture('kept');
 assert.equal(await dialog.getByRole('button',{name:/^Try .* example$/}).count(),0,'Avoid two competing previews of the same format');
 assert.deepEqual(errors,[]);
 await page.close();
 console.log('PASS preview supplied data, copy format and reopen '+path);
}
}finally{await browser.close()}
