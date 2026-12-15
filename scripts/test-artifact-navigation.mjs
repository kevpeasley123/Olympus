import {preview} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
// Run after npm run build. No native IPC or remote assets.
const server=await preview({preview:{host:"127.0.0.1",port:31484,strictPort:true,open:false},logLevel:"error"});
const base="http://127.0.0.1:31484";
const browser=await chromium.launch({channel:"msedge",headless:true,args:['--mute-audio']});
try{
 for(const reducedMotion of ['no-preference','reduce']){
  const p=await browser.newPage({viewport:{width:1280,height:800},reducedMotion});
  p.setDefaultTimeout(8000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await p.addInitScript(()=>localStorage.setItem('olympus.mode','command'));
  await p.goto(base);
  const draft=p.locator('#olympus-console-input');
  const message="Please keep this draft while I inspect a project.";
  await draft.fill(message);
  const explore=p.getByRole('button',{name:'Explore stars'});
  await explore.click();
  const panel=p.getByRole('region',{name:'Star details'});
  const project=panel.getByRole('button',{name:/^Project /}).first();
  await project.waitFor();
  const title=await project.innerText();
  await project.click();
  await panel.getByRole('button',{name:'Open project'}).click();
  await p.locator('.mode-project .panel-slot-projects').waitFor();
  assert((await p.locator('.mode-project .panel-slot-projects').innerText()).toLowerCase().includes(title.trim().toLowerCase()));
  await p.getByRole('button',{name:'Command',exact:true}).first().click();
  await draft.waitFor();
  assert.equal(await draft.inputValue(),message);
  assert.equal(await panel.count(),0);
  const orbit=p.getByRole("button",{name:"Open orbit",exact:true});
  await orbit.click();
  const dialog=p.getByRole("dialog",{name:"Olympus orbit"});
  await dialog.waitFor();
  await p.keyboard.press("/");
  const field=dialog.getByRole("searchbox");
  assert(await field.evaluate(input=>input===document.activeElement));
  await field.fill(title.trim());
  await field.press("Enter");
  assert.equal((await dialog.locator("h2").innerText()).toLowerCase(),title.trim().toLowerCase());
  await dialog.getByRole("button",{name:"Open project",exact:true}).click();
  await dialog.waitFor({state:"hidden"});
  await p.locator(".mode-project .panel-slot-projects").waitFor();
  await p.getByRole("button",{name:"Command",exact:true}).first().click();
  await draft.waitFor();
  assert.equal(await draft.inputValue(),message);
  await orbit.click();await dialog.waitFor();
  await p.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  assert(await orbit.evaluate(button=>button===document.activeElement));
  assert.equal(await draft.inputValue(),message);
  assert.deepEqual(errors,[]);
  console.log('PASS production browser profile, star to project and draft retained',reducedMotion);
  await p.close();
 }
}finally{await browser.close();await new Promise(done=>server.httpServer.close(done))}
