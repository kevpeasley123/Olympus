// Optional wall-clock reliability exercise. Uses only synthetic records and a
// headless component, with no native IPC, servers or provider access.
import {build} from "esbuild";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdir, writeFile} from "node:fs/promises";
const minutes=Number(process.argv[2]??2);
assert(Number.isInteger(minutes)&&minutes>=1&&minutes<=120,"Pass a duration of 1–120 minutes.");
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:"jsx",contents:`
import React from "react";
import {createRoot} from "react-dom/client";
import {useCommandArmory} from "./src/hooks/useCommandArmory";
import {useCommandView} from "./src/hooks/useCommandView";
import fixture from "./src/services/capabilitiesFixture.json";
import {INTAKE_CHANGED,skillDescriptor} from "./src/services/resourceIntake";
const stats=window.stats={refresh:0,polls:0,edits:0,commit:0,parallel:0,high:0,stale:0,renders:0,failures:0};
const catalog=Array.from({length:100},(_,i)=>skillDescriptor({id:"resource-skill-"+i,name:"Scene guide "+i,instructions:"",profile:{kind:"guidance",enabled:true}}));
const client={
 capabilities:async()=>{
   const epoch=stats.edits;
   const id=++stats.refresh;
   stats.high=Math.max(stats.high,++stats.parallel);
   await new Promise(done=>setTimeout(done,id%3===0?180:35));
   stats.parallel--;
   if(id%19===0){stats.failures++;throw Error("Fixture unavailable")}
   return structuredClone({...fixture.capabilities,skills:catalog,observedAt:String(epoch)});
 },
 missions:async()=>{
   stats.polls++;
   return structuredClone(stats.polls%8===0?fixture.missions.none:fixture.missions.researchActive);
 }
};
window.burst=()=>{
   const focus=()=>window.dispatchEvent(new Event("focus"));
   focus();
   for(let i=0;i<10;i++){
     stats.edits++;
     window.dispatchEvent(new Event(INTAKE_CHANGED));
     focus();
   }
};
window.show=visible=>{
 Object.defineProperty(document,"hidden",{value:!visible,configurable:true});
 document.dispatchEvent(new Event("visibilitychange"));
};
function Fixture(){
 const state=useCommandArmory(true,client);
 const view=useCommandView(state.capabilities,state.missions);
 React.useEffect(()=>{
   if(!state.capabilities)return;
   const epoch=Number(state.capabilities.observedAt);
   if(epoch<stats.commit)stats.stale++;
   stats.commit=epoch;
 },[state.capabilities]);
 stats.renders++;
 return <output>{state.capabilities?.skills.length} / {view.agent}</output>;
}
const root=createRoot(document.getElementById("root"));
window.stopFixture=()=>root.unmount();
root.render(<Fixture/>);
`},bundle:true,format:"iife",platform:"browser",write:false,define:{"process.env.NODE_ENV":'"production"'}});
const browser=await chromium.launch({channel:"msedge"});
const folder="output/armory-endurance";await mkdir(folder,{recursive:true});
try{
 const p=await browser.newPage();
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.route("**/*",r=>r.abort());
 await p.setContent('<div id="root"></div>');
 await p.addScriptTag({content:bundle.outputFiles[0].text});
 await p.waitForFunction(()=>window.stats?.polls>0,null,{timeout:10000});
 const rows=[];
 const start=Date.now();
 for(let i=0;i<minutes*2;i++){
   await p.evaluate(i=>{
     if(i%4===0)window.show(true);
     if(i%4===2)window.show(false);
     if(i%2===0)window.burst();
   },i);
   await p.waitForTimeout(Math.max(0,start+(i+1)*30000-Date.now()));
   const row=await p.evaluate(()=>({...window.stats,hidden:document.hidden,visible:document.body.innerText}));
   rows.push({seconds:Math.round((Date.now()-start)/1000),...row});
   await writeFile(folder+"/run-"+minutes+".json",JSON.stringify(rows,null,2));
   assert.deepEqual(errors,[]);assert.equal(row.high,1);assert.equal(row.stale,0);
   assert(row.visible.startsWith("100 /"));
   if(i%20===19)console.log(rows.at(-1));
 }
 await p.evaluate(()=>{window.show(true);window.burst()});
 await p.waitForTimeout(650);
 await p.evaluate(()=>window.burst());
 await p.waitForFunction(()=>window.stats.commit===window.stats.edits,null,{timeout:5000});
 await p.evaluate(()=>window.stopFixture());
 const final=await p.evaluate(()=>window.stats);
 assert.equal(final.high,1);
 assert.equal(final.stale,0);
 assert.deepEqual(errors,[]);
 console.log("PASS Armory endurance",minutes,final);
}finally{await browser.close()}
