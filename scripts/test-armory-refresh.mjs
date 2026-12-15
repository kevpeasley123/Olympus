// Exercise the real React hook with deferred, synthetic desktop reads.
import {build} from "esbuild";
import {chromium} from "playwright";
import assert from "node:assert/strict";
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:"jsx",contents:`
import React from "react";
import {createRoot} from "react-dom/client";
import {useCommandArmory,ARMORY_POLL} from "./src/hooks/useCommandArmory";
import {INTAKE_CHANGED} from "./src/services/resourceIntake";
window.snapshots=[];
const queue=window.queue=[];
const client={
 capabilities:()=>new Promise((resolve,reject)=>queue.push({resolve,reject})),
 missions:async()=>{window.reads++;return {observedAt:String(window.reads),missions:[{id:"test",status:"running",citations:[]}]}},
};
window.reads=0;
window.update=()=>window.dispatchEvent(new Event(INTAKE_CHANGED));
window.focusTrigger=()=>window.dispatchEvent(new Event("focus"));
window.show=visible=>{
 Object.defineProperty(document,"hidden",{value:!visible,configurable:true});
 document.dispatchEvent(new Event("visibilitychange"));
};
window.cadence=ARMORY_POLL;
function Fixture(){
 const state=useCommandArmory(true,client);
 React.useEffect(()=>{window.snapshots.push([state.capabilities?.observedAt??null,state.capabilitiesError])},[state.capabilities,state.capabilitiesError]);
 return null;
}
const root=createRoot(document.getElementById("root"));
window.stopFixture=()=>root.unmount();
root.render(<Fixture/>);
`},bundle:true,format:"iife",platform:"browser",write:false,define:{"process.env.NODE_ENV":'"production"'}});
const browser=await chromium.launch({channel:"msedge"});
try{
 const p=await browser.newPage();
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.route("**/*",r=>r.abort());
 await p.setContent('<div id="root"></div>');
 await p.addScriptTag({content:bundle.outputFiles[0].text});
 await p.waitForFunction(()=>window.queue?.length===1);
 const count=()=>p.evaluate(()=>window.queue.length);
 await p.evaluate(()=>{for(let i=0;i<10;i++){window.focusTrigger();window.update()}});
 assert.equal(await count(),1,"Focus and edit bursts should not produce parallel reads");
 await p.evaluate(()=>window.queue[0].resolve({observedAt:"old"}));
 await p.waitForFunction(()=>window.queue.length===2);
 await p.evaluate(()=>window.queue[1].resolve({observedAt:"saved"}));
 await p.waitForFunction(()=>window.snapshots.at(-1)[0]==="saved");
 assert(!await p.evaluate(()=>window.snapshots.some(([id])=>id==="old")),"Do not publish a superseded view");
 await p.evaluate(()=>{window.focusTrigger();window.focusTrigger()});
 assert.equal(await count(),2,"Avoid immediate focus refetch");
 await p.evaluate(()=>window.update());
 await p.waitForFunction(()=>window.queue.length===3);
 await p.evaluate(()=>window.queue[2].reject(Error("offline")));
 await p.waitForFunction(()=>window.snapshots.at(-1)[1]?.includes("offline"));
 await p.evaluate(()=>window.focusTrigger());
 await p.waitForFunction(()=>window.queue.length===4);
 await p.evaluate(()=>window.queue[3].resolve({observedAt:"back"}));
 await p.waitForFunction(()=>window.snapshots.at(-1)[0]==="back"&&window.snapshots.at(-1)[1]===null);
 const {liveMissionMs}=await p.evaluate(()=>window.cadence);
 const active=await p.evaluate(()=>window.reads);
 await p.waitForFunction(n=>window.reads>n,active,{timeout:liveMissionMs+2000});
 const before=await p.evaluate(()=>{window.show(false);return window.reads});
 await p.waitForTimeout(liveMissionMs+500);
 assert.equal(await p.evaluate(()=>window.reads),before,"Minimized dashboards do not poll at foreground cadence");
 await p.evaluate(()=>window.show(true));
 await p.waitForFunction(n=>window.reads>n,before,{timeout:1500});
 await p.evaluate(()=>window.update());
 await p.waitForFunction(()=>window.queue.length===5);
 await p.evaluate(()=>{window.update();window.stopFixture();window.queue[4].resolve({observedAt:"late"});window.focusTrigger();window.update()});
 await p.waitForTimeout(150);
 assert.equal(await count(),5);
 assert.deepEqual(errors,[]);
 console.log("PASS actual Armory hook: focus bursts, stale reads, edit invalidation, error recovery, minimized cadence, resume and teardown");
}finally{await browser.close()}
