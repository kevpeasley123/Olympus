// Repeated open, seek, cancel and teardown in one Command session.
// Vite is loopback only, replies are synthetic, all other origins are blocked.
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const minutes=Number(process.argv[2]??0);
assert(Number.isFinite(minutes)&&minutes>=0&&minutes<=150);
const out='output/armory-endurance';
await mkdir(out,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:31446,strictPort:true,open:false,hmr:false,watch:null},logLevel:'error'});
await server.listen();
const base='http://127.0.0.1:31446';
let browser;
try{
 browser=await chromium.launch({channel:'msedge',args:['--mute-audio']});
 const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
 const failures=[];
 page.on('pageerror',e=>failures.push(e.message));
 page.on('console',m=>{if(/too many active webgl/i.test(m.text()))failures.push(m.text())});
 page.setDefaultTimeout(15000);
 await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 await page.goto(base+'/harness/command-agent-harness.html?flagship&workspace&scenario=idle&armory-demo&large-library');
 await page.waitForSelector('html[data-visual-ready]',{timeout:75000});
 await page.evaluate(async()=>{
   window.actions=[];
   for(const name of ['fixture:dispatch','fixture:export'])window.addEventListener(name,()=>window.actions.push(name));
   const {sceneDemo,tableDemo}=await import('/src/services/armoryOutputs.ts');
   for(const [kind,data] of [['scene',sceneDemo],['table',tableDemo]]){
     const detail='Local test.\n\n```olympus-'+kind+'\n'+JSON.stringify(data)+'\n```';
     window.dispatchEvent(new CustomEvent('fixture:conversation-reply',{detail}));
   }
 });
 const btn=name=>page.getByRole('button',{name,exact:true}).last();
 const cdp=await page.context().newCDPSession(page);
 const start=Date.now(),samples=[];
 let cycles=0,cancels=0,seek=0;
 do{
   const begin=Date.now();
   await btn('Preview 3D explainer').click();
   await btn('Play').waitFor();
   const opened=Date.now()-begin;
   await page.getByLabel('Video time').fill(String((cycles*7)%13));seek++;
   if(cycles%5===0){
     await btn('Prepare video').click();
     await btn('Cancel export').waitFor();
     if(cycles%10===0){await btn('Cancel export').click();await btn('Prepare video').waitFor()}
     cancels++;
   }else{
     await btn('Play').click();await btn('Pause').waitFor();
   }
   await btn('Close preview').click();
   await page.locator('.output-studio').waitFor({state:'detached'});
   await btn('Preview data table').click();
   await page.locator('.output-studio table').waitFor();
   await btn('Close preview').click();
   await page.locator('.output-studio').waitFor({state:'detached'});
   assert.deepEqual(await page.evaluate(()=>window.actions),[]);
   assert.deepEqual(failures,[]);
   cycles++;
   if(cycles===1||cycles%5===0)await cdp.send('HeapProfiler.collectGarbage');
   const {usedSize}=await cdp.send('Runtime.getHeapUsage');
   const {nodes,jsEventListeners}=await cdp.send('Memory.getDOMCounters');
   samples.push({cycles,cancels,seek,seconds:Math.round((Date.now()-start)/1000),opened,heapMiB:+(usedSize/1048576).toFixed(1),nodes,jsEventListeners});
   await writeFile(out+'/lifecycle-'+minutes+'.json',JSON.stringify(samples,null,2));
   if(minutes>0)await page.waitForTimeout(Math.max(0,Math.min(30000-(Date.now()-begin),start+minutes*60000-Date.now())));
 }while(minutes?Date.now()-start<minutes*60000:cycles<12);
 await page.waitForTimeout(500);
 await cdp.send('HeapProfiler.collectGarbage');
 await cdp.send('DOM.enable');
 const {detachedNodes}=await cdp.send('DOM.getDetachedDomNodes');
 const previews=detachedNodes.filter(({treeNode:n})=>n.nodeName==='CANVAS'&&n.attributes?.includes('data-engine')&&n.attributes?.some(v=>v.startsWith('three.js')));
 assert(previews.length<=1,'Retained '+previews.length+' detached Three.js canvases after closing previews');
 for(const {treeNode:n} of previews){
   const a=n.attributes;
   assert(a[a.indexOf('width')+1]==='1'&&a[a.indexOf('height')+1]==='1','Full render buffer retained on idle');
 }
 const steady=samples.filter(r=>r.cycles%5===0);
 const initial=steady[0],final=steady.at(-1);
 if(steady.length>1){
   assert(final.heapMiB<initial.heapMiB+24,'Check retained heap');
   assert(final.nodes<initial.nodes+500,'Check retained nodes');
   assert(final.jsEventListeners<initial.jsEventListeners+200,'Check retained listeners');
 }
 console.log('PASS',JSON.stringify({initial,final,last:samples.at(-1)}));
}finally{await browser?.close();await server.close()}
