// Opt-in acceptance. Uses the installed offline runtime, synthetic text, and
// muted Edge. The IPC transport is simulated. Audio and playback are real.
import {build} from "esbuild";
import {chromium} from "playwright";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {mkdir,writeFile} from "node:fs/promises";
import {statSync} from "node:fs";
import {resolve} from "node:path";
import assert from "node:assert/strict";

const text = "Good morning, sir. I'd take the library up on that six-seat lab for Thursday. They need an answer by noon today. You wanted to see where people get stuck before anyone explains the prototype. In the auditorium, you'd get forty people watching one person try it. In the lab, you could watch six people make their own first attempt.\n\nOne thought on the garden guide. The volunteers noticed the warning and still picked the only plant we named. What if the problem is the lack of a second choice? That bird study gives us a way to test the idea on one page before we redesign anything.";
const folder = resolve("output/local-brief-audio");
const root = resolve(process.env.APPDATA,"com.projectolympus.commandstation/local-voice");
const configured = (name,relative,check) => {
  const path = process.env[name];
  return path && check(statSync(path,{throwIfNoEntry:false})) ? path : resolve(root,relative);
};
const python = configured("OLYMPUS_VOICE_PYTHON","runtime/Scripts/python.exe",s=>s?.isFile());
const models = configured("OLYMPUS_VOICE_MODELS","models",s=>s?.isDirectory());
await mkdir(folder,{recursive:true});
const {outputFiles} = await build({entryPoints:["src/services/realtimeVoice.ts"],
  bundle:true,format:"iife",globalName:"OlympusVoice",write:false,logLevel:"warning"});
const server = createServer((req,res)=>{
  res.setHeader("Content-Type","text/html");
  res.end("<button>Read example</button>");
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser = await chromium.launch({channel:"msedge",args:["--mute-audio"]});
let child;
try {
  const page = await browser.newPage();
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const base = "http://127.0.0.1:"+server.address().port;
  await page.route("**/*", route => new URL(route.request().url()).origin===base ? route.continue() : route.abort());
  await page.goto(base);
  await page.exposeFunction("synthesize",async(parts,voice,callbackId)=>{
    assert.equal(parts.join(" ").replace(/\s+/g," "),text.replace(/\s+/g," "));
    assert.equal(voice,"af_sarah");
    child=spawn(python,["-I","-X","utf8","src-tauri/src/commands/local_speech.py"],{
      env:{...process.env,OLYMPUS_VOICE_MODELS:models,HF_HUB_OFFLINE:"1"},windowsHide:true,
      stdio:["pipe","pipe","inherit"],timeout:120000
    });
    const exit = new Promise((resolve,reject)=>{child.on("error",reject);child.on("exit",resolve);});
    const lines=createInterface({input:child.stdout});
    child.stdin.end(JSON.stringify({kind:"brief",voice,parts}));
    let index=0, complete=false;
    for await(const line of lines){
      if(!line.startsWith("{"))continue;
      const part=JSON.parse(line);
      assert(!part.error,part.error);
      if(part.value==="complete"){complete=true;break;}
      assert.equal(part.index,index++);
      await writeFile(resolve(folder,"clip-"+part.index+".wav"),Buffer.from(part.audioBase64,"base64"));
      await page.evaluate(({callbackId,part})=>window.callbacks.get(callbackId)({index:part.index,message:part}),{callbackId,part});
    }
    assert.equal(await exit,0);
    assert(complete);
    assert.equal(index,parts.length);
    await page.evaluate(({callbackId,index})=>{
      window.workerDone=performance.now()-window.started;
      window.callbacks.get(callbackId)({index,end:true});
    },{callbackId,index});
  });
  await page.addScriptTag({content:outputFiles[0].text});
  await page.evaluate(async text=>{
    window.callbacks=new Map();
    window.clips=[];window.receipts=[];window.calls=[];
    window.__TAURI_INTERNALS__={
      transformCallback(callback){const id=window.callbacks.size+1;window.callbacks.set(id,callback);return id;},
      unregisterCallback(id){window.callbacks.delete(id);},
      invoke:async(command,args)=>{
        window.calls.push(command);
        if(command==="stream_local_brief")return window.synthesize(args.parts,args.voice,args.onPart.id);
        throw new Error("Unexpected command "+command);
      }
    };
    const voice=new OlympusVoice.RealtimeVoice({
      audio:()=>{
        const clip=new Audio(), timing={};
        window.clips.push(timing);
        clip.addEventListener("playing",()=>{timing.starts=performance.now()-window.started;timing.duration=clip.duration;});
        clip.addEventListener("ended",()=>{timing.ends=performance.now()-window.started;});
        return clip;
      }
    });
    voice.configure({update:(_,value)=>window.receipts.push(value.playback)});
    await voice.applyPreferences({autoSpeak:true,speechProvider:"local",localVoice:"af_sarah"});
    document.querySelector("button").onclick=()=>{
      window.started=performance.now();
      void voice.replay(text,"conversation-briefing-skill-example");
    };
  },text);
  await page.getByRole("button").click();
  await page.waitForFunction(()=>window.receipts.length>1,null,{timeout:160000});
  const report=await page.evaluate(()=>({clips:window.clips,workerDone:window.workerDone,
    receipts:window.receipts,calls:window.calls}));
  report.gaps=report.clips.slice(1).map((clip,i)=>clip.starts-report.clips[i].ends);
  await writeFile(resolve(folder,"report.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  assert.deepEqual(errors,[]);
  assert.deepEqual(report.receipts,["pending","completed"]);
  assert.deepEqual(report.calls,["stream_local_brief"]);
  assert(report.clips.length>=2);
  assert(report.clips[0].starts<report.workerDone);
  assert(report.clips.every(clip=>clip.ends>clip.starts));
  assert(report.gaps.every(gap=>gap>=0&&gap<500));
} finally {
  if(child?.exitCode===null)child.kill();
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
