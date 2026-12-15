import {build} from 'esbuild';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const root=resolve('output/brief-details');
await mkdir(root,{recursive:true});
await build({stdin:{contents:`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {BriefingDetails, BriefingReference} from './src/components/panels/BriefingDetails';
import {SkillRunResult} from './src/components/panels/SkillRunResult';
import './src/components/panels/conversationPanel.css';
window.calls=[];
const spoken='A short spoken update.';
const run={id:'skill-fixture',skillId:'opening-brief',status:'completed',engine:'claude-code',agent:'olympus',toolCalls:3,startedAt:'2026-12-08T08:00:00Z',finishedAt:'2026-12-08T08:01:00Z',output:{brief:spoken,coverage:'Original note read; calendar not checked.',items:[{headline:'The project is ready for a small trial',why:'This lets the saved idea be evaluated before expanding it.',recommendation:'Olympus suggests trying the existing workflow on one small project.',actionNeeded:false,sources:[{tool:'read_vault_note',reference:'01 - Projects/'+('LongProjectName'.repeat(12))+'.md'}]}]}};
window.__TAURI_INTERNALS__={invoke:async(command,args)=>{
 window.calls.push({command,args});
 if(command!=='list_skill_runs')throw Error('Unexpected side effect: '+command);
 if(location.search.includes('error')&&window.calls.length===1)throw Error('fixture');
 if(location.search.includes('mismatch'))return [{...run,output:{...run.output,brief:'Different spoken content'}}];
 if(location.search.includes('missing'))return [];
 if(location.search.includes('malformed'))return [{...run,output:{...run.output,items:[{sources:[null]}]}}];
 if(location.search.includes('uncertain'))return [{...run,mailLimit:'busy',output:{...run.output,items:[{...run.output.items[0],sources:[
   {tool:'read_vault_note',reference:'Projects/Workshop.md',verified:false},
   {tool:'read_mail_thread',reference:'1276ea062ba315c2',verified:true,paged:true}
 ]}]}}];
 return [run];
}};
function Reader(){
 const [selection,pin]=React.useState(null);
 return <main>{selection&&<BriefingReference selection={selection} onClose={()=>pin(null)}/>}<article className="conversation-bubble assistant"><p>{spoken}</p><BriefingDetails messageId="conversation-briefing-skill-fixture" spoken={spoken} onPin={pin}/></article><aside><SkillRunResult run={run}/></aside></main>;
}
createRoot(document.getElementById('root')).render(<Reader/>);
`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,format:'esm',outfile:resolve(root,'app.js'),jsx:'automatic',logLevel:'warning'});
await writeFile(resolve(root,'index.html'),'<!doctype html><html><head><link rel="stylesheet" href="app.css"><style>body{margin:24px;background:#111a24;color:#eee;font:16px system-ui}main{max-width:560px;margin:auto}aside{margin-top:40px}.conversation-bubble{box-sizing:border-box;max-width:100%}</style></head><body><div id="root"></div><script type="module" src="app.js"></script></body></html>');
const server=createServer(async(req,res)=>{try{const file=resolve(root,'.'+new URL(req.url,'http://local').pathname.replace(/\/$/,'/index.html'));if(!file.startsWith(root+sep))throw Error();res.setHeader('Content-Type',extname(file)==='.js'?'text/javascript':extname(file)==='.css'?'text/css':'text/html');res.end(await readFile(file));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1100,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 const base='http://127.0.0.1:'+server.address().port;
 await page.goto(base);assert.equal(await page.evaluate(()=>window.calls.length),0,'details must be lazy');
 await page.getByText('Details and suggestions',{exact:true}).click({timeout:2500});
 const detail=page.locator('.console-briefing-details');
 await detail.getByText('This lets the saved idea be evaluated before expanding it.',{exact:true}).waitFor();
 assert(await detail.getByText('Olympus suggests trying the existing workflow on one small project.',{exact:true}).isVisible());
 assert(await page.locator('aside').getByText('Olympus suggests trying the existing workflow on one small project.',{exact:true}).isVisible(),'existing result view must retain suggestions');
 assert.deepEqual(await page.evaluate(()=>window.calls),[{command:'list_skill_runs',args:{runId:'skill-fixture'}}]);
 await detail.getByText('Sources and coverage',{exact:true}).click();
 await detail.getByRole('button',{name:'Keep in view'}).click();
 const reference=page.getByLabel('Brief item for reference');
 await reference.getByText('Reasoning and sources').click();
 assert.match(await reference.innerText(),/Vault note/);
 await reference.getByText(/Vault note/).click();
 assert.match(await reference.innerText(),/read_vault_note/);
 assert.match(await reference.innerText(),/calendar not checked/);
 await reference.getByRole('button',{name:'Unpin'}).click();
 assert.equal(await reference.count(),0);
 assert.equal(await page.evaluate(()=>window.calls.length),1,'reading aids stay local');
 await detail.getByText('Details and suggestions',{exact:true}).click();
 await page.screenshot({path:resolve(root,'desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:resolve(root,'narrow.png'),fullPage:true});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'long sources must wrap');
 await detail.getByText('Details and suggestions',{exact:true}).click();await detail.getByText('Details and suggestions',{exact:true}).click();
 assert.equal(await page.evaluate(()=>window.calls.length),1,'reopening details must reuse the result');
 await page.goto(base+'?uncertain');
 await page.getByText('Details and suggestions',{exact:true}).click();
 await detail.getByText('One source could not be confirmed.',{exact:true}).waitFor({timeout:3000});
 await detail.getByText('Sources and coverage',{exact:true}).click();
 assert.match(await detail.innerText(),/Workshop/);
 assert.doesNotMatch(await detail.innerText(),/1276ea062ba315c2/);
 assert.match(await detail.innerText(),/Gmail was still updating when this brief started/);
 assert.match(await detail.innerText(),/Read in sections/);
 await detail.getByText(/Gmail thread/).click();
 assert.match(await detail.innerText(),/may have missed details/);
 assert.match(await detail.innerText(),/1276ea062ba315c2/);
 for(const scenario of ['mismatch','missing','error','malformed']){
  await page.goto(base+'/?'+scenario);await page.getByText('Details and suggestions',{exact:true}).click();
  await page.getByText('Details are unavailable for this saved brief.',{exact:true}).waitFor();
  assert.equal(await page.locator('.console-briefing-details').getByText('The project is ready for a small trial',{exact:true}).count(),0,'never show mismatched evidence');
  if(scenario==='error'){await page.getByRole('button',{name:'Reload details'}).click();await page.locator('.console-briefing-details').getByText('The project is ready for a small trial',{exact:true}).first().waitFor();assert.equal(await page.evaluate(()=>window.calls.length),2);}
 }
 assert.deepEqual(errors,[]);console.log('PASS lazy bound briefing details, suggestions, no generation/speech/save, unavailable cases and narrow layout');
}finally{await browser.close();server.close();}
