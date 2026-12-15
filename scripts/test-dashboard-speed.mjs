import { preview } from "vite";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";

// Uses the local production bundle and browser fixtures. No desktop IPC or remote assets.
const reference = process.argv.includes("--baseline");
const server = await preview({preview:{host:"127.0.0.1",port:31482,strictPort:true,open:false},logLevel:"error"});
const base = "http://127.0.0.1:31482";
const browser = await chromium.launch({channel:"msedge",headless:true});
const records=[];
try{
 for (const reducedMotion of ["no-preference","reduce"]){
  for(let round=0;round<3;round++){
   const page=await browser.newPage({viewport:{width:1440,height:950},reducedMotion});
   const errors=[]; page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
   await page.addInitScript(()=>{
    localStorage.setItem("olympus.mode","command");
    window.samples={};
    const watch=()=>{
     const element=document.querySelector("#olympus-console-input");
     if(element && element.getBoundingClientRect().width){
      window.samples.mounted??=performance.now();
      const shell=element.closest(".panel-slot-chat");
      if(shell && Number(getComputedStyle(shell).opacity)>=0.95){
       window.samples.visible=performance.now();return;
      }
     }
     requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
   });
   await page.goto(base,{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>window.samples.visible,null,{timeout:12000});
   await page.locator("#olympus-console-input").fill("Draft stays here");
   const data=await page.evaluate(async()=>{
    const sample=async (label,selector)=>{
     const action=Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()===label && b.offsetWidth);
     if(!action)throw Error("Missing mode "+label);
     const start=performance.now(); action.click();
     let mounted,visible;
     while(performance.now()-start<5000){
      await new Promise(requestAnimationFrame);
      const el=document.querySelector(selector);
      if(!el||!el.offsetWidth)continue;
      mounted??=performance.now()-start;
      if(Number(getComputedStyle(el).opacity)>=0.95){visible=performance.now()-start;break;}
     }
     if(!visible)throw Error("No visible surface for "+label);
     return {mounted,visible};
    };
    const projects=await sample("Project",".mode-project .panel-slot-projects");
    const research=await sample("Research",".mode-research .panel-slot-library-resident");
    const back=await sample("Command",".mode-command .panel-slot-chat");
    return {chat:window.samples,projects,research,back};
   });
   assert.equal(await page.locator("#olympus-console-input").inputValue(),"Draft stays here");
   assert.deepEqual(errors,[]);
   records.push({reducedMotion,round,...data});
   await page.close();
  }
 }
 const folder="output/dashboard-speed";
 await mkdir(folder,{recursive:true});
 await writeFile(folder+(reference?"/baseline.json":"/result.json"),JSON.stringify(records,null,2));
 for(const mode of ["no-preference","reduce"]){
  const series=records.filter(r=>r.reducedMotion===mode);
  const median=(key,field)=>Math.round(series.map(r=>r[key][field]).sort((a,b)=>a-b)[1]);
  console.log(mode,["chat","projects","research","back"].map(key=>key+" "+median(key,"mounted")+"/"+median(key,"visible")).join(", "));
  if(!reference)for(const key of ["chat","projects","research","back"]){
    assert(median(key,"visible")-median(key,"mounted")<100,"Panel is mounted but held invisible: "+key);
  }
 }
}finally{
 await browser.close();
 await new Promise(resolve=>server.httpServer.close(resolve));
}
