import { build } from "esbuild";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir("output/tests",{recursive:true});
await build({entryPoints:["src/services/realtimeVoice.ts"],bundle:true,format:"esm",platform:"node",
  outfile:"output/tests/brief-voice.mjs",logLevel:"warning"});
const {RealtimeVoice} = await import("../output/tests/brief-voice.mjs");
const text = "Good morning, sir. The museum can offer you a quiet trial before the doors open on Friday. They need a reply by Thursday afternoon. This is your chance to see whether a visitor can find the audio guide without a demonstration. I'd ask the curator to invite one person and let them try the entrance alone. The launch photos can wait.";
const tick = () => new Promise(resolve=>setTimeout(resolve,0));
async function fixture() {
  const clips=[], plays=[], updates=[], stops=[];
  let deliver, finish, reject, phrases;
  const forbidden=()=>{throw Error("No external provider or microphone");};
  const voice=new RealtimeVoice({
    secret:forbidden, microphone:forbidden, peer:forbidden, exchange:forbidden,
    localStream:(parts,voiceName,id,send)=>{
      phrases=parts;
      deliver=index=>send({index,audioBase64:"UklGRg=="});
      return new Promise((resolve,fail)=>{finish=resolve;reject=fail;});
    },
    localCancel:async id=>{stops.push(id);},
    audio:()=>{
      const clip={src:"",muted:false,play:async()=>{plays.push(clip);},pause(){this.paused=true;},removeAttribute(){},load(){}};
      clips.push(clip);
      return clip;
    }
  });
  voice.configure({answer:forbidden,update:(_,metadata)=>updates.push(metadata.playback),navigate:forbidden});
  await voice.applyPreferences({speechProvider:"local",localVoice:"af_sarah",autoSpeak:true});
  await voice.replay(text,"conversation-briefing-skill-fixture");
  await tick();
  assert(phrases?.length>=2,"long briefs start playback in complete sentences");
  assert.equal(phrases[0],"Good morning, sir. The museum can offer you a quiet trial before the doors open on Friday.");
  assert.equal(phrases.join(" ").replace(/\s+/g," "),text);
  assert(phrases.every(p=>/[.!?]$/.test(p)));
  return {voice,clips,plays,updates,stops,deliver,finish,reject,phrases};
}
{
  const f=await fixture();
  f.deliver(0);await tick();
  assert.equal(f.plays.length,1,"audio starts before the worker returns");
  assert.equal(f.voice.getSnapshot().phase,"SPEAKING");
  for(let i=1;i<f.phrases.length;i++)f.deliver(i);
  f.finish();await tick();
  assert.equal(f.plays.length,1,"no overlapping clips");
  for(let i=0;i<f.phrases.length;i++){
    assert.equal(f.updates.includes("completed"),false);
    f.plays[i].onended();await tick();
  }
  assert.deepEqual(f.updates,["pending","completed"]);
  assert.equal(f.stops.length,0);
  f.voice.stop();
}
{
  const f=await fixture();
  f.deliver(0);await tick();
  f.voice.stop();
  f.deliver(1);f.finish();await tick();
  assert.equal(f.plays.length,1);
  assert(f.plays[0].paused);
  assert.equal(f.stops.length,1);
  assert.deepEqual(f.updates,["pending","interrupted"]);
}
{
  const f=await fixture();
  f.deliver(0);await tick();
  f.plays[0].onended();await tick();
  assert.equal(f.voice.getSnapshot().phase,"PROCESSING","waiting for a clip is not speaking");
  f.reject(Error("synthetic worker failure"));await tick();
  assert.deepEqual(f.updates,["pending","unavailable"]);
  f.voice.stop();
}
await build({entryPoints:["src/services/localBriefAudio.ts"],bundle:true,format:"esm",platform:"node",
  outfile:"output/tests/brief-sentences.mjs",logLevel:"warning"});
const {localBriefParts}=await import("../output/tests/brief-sentences.mjs");
assert.deepEqual(localBriefParts("Good morning. This short reply should stay together."),[]);
const exact="Good morning, sir. We can ask the head of the lab, Dr. Stone, about the $42.50 charge. ";
const tricky=localBriefParts(exact+text);
assert.equal(tricky[0],exact.trim());
assert.equal(tricky.join(" "),exact+text);
const long=localBriefParts((text+" ").repeat(4));
assert(long.length<=6 && long.length>1);
assert.equal(long.join(" "),(text+" ").repeat(4).trim());
console.log("PASS early playback, exact sentence order, interruption, late parts, worker failure and single completion");
