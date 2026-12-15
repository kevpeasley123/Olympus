import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const base=process.argv[2]??'http://127.0.0.1:31432';
const out='output/armory-movies';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']});
try {
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,190))});
 await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 await page.route('**/harness/scene-lab.html',r=>r.fulfill({body:'<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#091020}canvas,video{display:block}</style><canvas></canvas>',contentType:'text/html'}));
 await page.goto(base+'/harness/scene-lab.html');
 const support=await page.evaluate(async()=>({
   webgl:!!document.createElement('canvas').getContext('webgl2'),
   encoder:typeof VideoEncoder==='function'&&(await VideoEncoder.isConfigSupported({codec:'vp8',width:1280,height:720,bitrate:4000000,framerate:24})).supported,
 }));
 console.log('Offline video support',support);
 assert(support.webgl&&support.encoder);
 await page.evaluate(async()=>{
   const {readOutput,sceneDemo}=await import('/src/services/armoryOutputs.ts');
   const {createSceneRenderer}=await import('/src/services/sceneRenderer.ts');
   const data=readOutput('scene',JSON.stringify(sceneDemo));
   const frame=document.querySelector('canvas');
   const renderer=createSceneRenderer(frame,data);
   Object.assign(window,{renderer,data,frame});
 });
 for(const time of [0,1.3,3.1,4.65,6.25,9.2,11.9]){
   await page.evaluate(t=>window.renderer.draw(t),time);
   await page.screenshot({path:out+'/orbit-'+time+'.png'});
 }
 await page.evaluate(async()=>{
   const {encodeMovie}=await import('/src/services/sceneVideo.ts');
   const pre=new AbortController();pre.abort();
   let cancelled=false;
   try{await encodeMovie(window.frame,window.renderer,window.data.duration,pre.signal,()=>{})}catch(e){cancelled=e.name==='AbortError'}
   if(!cancelled)throw Error("Cancel before encoding was ignored");
   const stop=new AbortController();
   try{await encodeMovie(window.frame,window.renderer,window.data.duration,stop.signal,progress=>{if(progress>0)stop.abort()});throw Error('Missed cancellation')}
   catch(e){if(e.name!=='AbortError')throw e}
   const run=new AbortController();
   window.videoBlob=await encodeMovie(window.frame,window.renderer,window.data.duration,run.signal,p=>{
     if(p<(window.progress??0)||p>1)throw Error("Invalid encoding progress");
     window.progress=p;
   });
   if(window.progress!==1)throw Error('Encoder did not finish.');
   window.renderer.dispose();
 });
 // A recycled context must reveal no pixels from a previous preview.
 // Compare output to a fresh context in the same browser and exercise
 // overlapping previews, late teardown and a lost idle context.
 await page.evaluate(async()=>{
   const {readOutput}=await import('/src/services/armoryOutputs.ts');
   const {createSceneRenderer}=await import('/src/services/sceneRenderer.ts');
   const alternate=readOutput('scene',JSON.stringify({title:'Second preview',shots:[{
     caption:'Only a cube',seconds:3,view:'front',objects:[{shape:'box',at:[0,0,0],size:1,color:'teal'}]
   }]}));
   const open=data=>{
     const frame=document.createElement('canvas'),renderer=createSceneRenderer(frame,data);
     const fingerprint=async t=>{
       renderer.draw(t);
       const pixels=frame.getContext('2d').getImageData(0,0,frame.width,frame.height).data;
       return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels))).join('-');
     };
     return {renderer,fingerprint};
   };
   const first=open(alternate),fresh=open(alternate);
   const expected=await fresh.fingerprint(1);
   if(await first.fingerprint(1)!==expected)throw Error('The previous shot affected the next preview');
   first.renderer.dispose();first.renderer.dispose();
   const orbit=open(window.data);
   if(await orbit.fingerprint(0)===expected)throw Error('A prior frame survived replacement');
   if(await fresh.fingerprint(1)!==expected)throw Error('Overlapping previews interfered');
   orbit.renderer.dispose();fresh.renderer.dispose();
   window.dispatchEvent(new Event('pagehide'));
   const reopened=open(alternate);
   if(await reopened.fingerprint(1)!==expected)throw Error('Reopening changed the picture');
   reopened.renderer.dispose();
 });
 const file=await page.evaluate(async()=>{
   const blob=window.videoBlob;
   return await new Promise((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;
     reader.readAsDataURL(blob);
   });
 });
 await writeFile(out+'/Two-orbits.webm',Buffer.from(file,'base64'));
 const info=await page.evaluate(async()=>{
   const video=document.createElement('video');video.muted=true;
   document.body.replaceChildren(video);
   const loaded=new Promise((resolve,reject)=>{
     video.onloadeddata=resolve;video.onerror=()=>reject(Error('Could not decode movie'));
     setTimeout(()=>reject(Error('Decode timed out')),12000);
   });
   video.src=URL.createObjectURL(window.videoBlob);
   await loaded;
   const result={duration:video.duration,width:video.videoWidth,height:video.videoHeight,bytes:window.videoBlob.size};
   for(const t of [11.5,2.3,5.1]){
     await new Promise((resolve,reject)=>{
       video.onseeked=resolve;video.currentTime=t;
       setTimeout(()=>reject(Error('Seek timeout')),7000);
     });
     if(Math.abs(video.currentTime-t)>.1)throw Error("Seek inaccurate");
   }
   return result;
 });
 console.log(info);
 assert.equal(info.width,1280);assert.equal(info.height,720);
 assert(Math.abs(info.duration-12)<.05);
 await page.screenshot({path:out+'/decoded.png'});
 assert.deepEqual(errors,[]);
 console.log('PASS 3D sequence, cancel, re-encode and independent browser playback');
}finally{await browser.close()}
