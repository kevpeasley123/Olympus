// One local VP8 track. Build a finite, indexed WebM with a known duration.
// Timestamps come from the frame number, never from the speed of the GPU.
interface Packet {time:number;key:boolean;data:Uint8Array}
export const FPS=24;
const WIDTH=1280,HEIGHT=720;
const config:VideoEncoderConfig={
  codec:"vp8",width:WIDTH,height:HEIGHT,bitrate:4_500_000,framerate:FPS,
  latencyMode:"realtime",hardwareAcceleration:"no-preference"
};

function join(...parts:Uint8Array[]){
  const result=new Uint8Array(parts.reduce((sum,p)=>sum+p.length,0));
  let offset=0;
  for(const part of parts){result.set(part,offset);offset+=part.length}
  return result;
}
function uint(n:number,width=1){
  if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid movie index.");
  while(n>=256**width)width++;
  const data=new Uint8Array(width);
  for(let i=width-1;i>=0;i--){data[i]=n%256;n=Math.floor(n/256)}
  return data;
}
function lengthField(size:number){
  // All-ones payload denotes unknown length and must be avoided.
  let width=1;
  while(size>=2**(7*width)-1)width++;
  const data=uint(size,width);
  data[0]|=1<<(8-width);
  return data;
}
function element(id:number,...values:(Uint8Array|string|number)[]){
  const parts=values.map(v=>typeof v==="number"?uint(v):typeof v==="string"?new TextEncoder().encode(v):v);
  const length=parts.reduce((sum,p)=>sum+p.length,0);
  return join(uint(id),lengthField(length),...parts);
}
function movie(packets:Packet[],duration:number){
  const e=element;
  const header=e(0x1a45dfa3,e(0x4286,1),e(0x42f7,1),e(0x42f2,4),e(0x42f3,8),
    e(0x4282,"webm"),e(0x4287,2),e(0x4285,2));
  const durationBytes=new Uint8Array(8);
  new DataView(durationBytes.buffer).setFloat64(0,duration*1000);
  const info=e(0x1549a966,e(0x2ad7b1,1_000_000),e(0x4489,durationBytes),e(0x4d80,"Olympus"),e(0x5741,"Olympus"));
  const tracks=e(0x1654ae6b,e(0xae,e(0xd7,1),e(0x73c5,1),e(0x83,1),e(0x9c,0),
    e(0x86,"V_VP8"),e(0x23e383,Math.round(1e9/FPS)),e(0xe0,e(0xb0,WIDTH),e(0xba,HEIGHT))));
  const clusters:Uint8Array[]=[],cues:Uint8Array[]=[];
  let offset=info.length+tracks.length;
  for(let i=0;i<packets.length;){
    const start=packets[i].time;
    if(!packets[i].key)throw Error("A movie segment is missing its starting frame.");
    const blocks:Uint8Array[]=[];
    do{
      const p=packets[i++];
      const delta=p.time-start;
      if(delta<0||delta>32767)throw Error("Unexpected frame order.");
      const frameHeader=new Uint8Array([0x81,delta>>8,delta&255,p.key?0x80:0]);
      blocks.push(e(0xa3,frameHeader,p.data));
    }while(i<packets.length&&!packets[i].key);
    const cluster=e(0x1f43b675,e(0xe7,start),...blocks);
    cues.push(e(0xbb,e(0xb3,start),e(0xb7,e(0xf7,1),e(0xf1,offset))));
    clusters.push(cluster);
    offset+=cluster.length;
  }
  return new Blob([header,e(0x18538067,info,tracks,...clusters,e(0x1c53bb6b,...cues))],{type:"video/webm"});
}

function checkCancel(signal:AbortSignal){
  if(signal.aborted)throw new DOMException("Export cancelled.","AbortError");
}

export async function encodeMovie(canvas:HTMLCanvasElement,renderer:{draw:(time:number)=>void},duration:number,
    signal:AbortSignal,progress:(fraction:number)=>void){
  checkCancel(signal);
  if(canvas.width!==WIDTH||canvas.height!==HEIGHT||!Number.isInteger(duration)||duration<2||duration>36)
    throw Error("Unsupported video dimensions or length.");
  if(typeof VideoEncoder==="undefined"||typeof VideoFrame==="undefined"||!(await VideoEncoder.isConfigSupported(config)).supported)
    throw Error("This window cannot encode VP8 video. You can still preview the animation.");
  checkCancel(signal);
  const packets:Packet[]=[];
  let failure:Error|undefined,bytes=0;
  const encoder=new VideoEncoder({
    error:error=>{failure=error},
    output:chunk=>{
      bytes+=chunk.byteLength;
      if(bytes>32*1024*1024){failure=Error("Video exceeds 32 MiB. Shorten the scene first.");return}
      const data=new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({key:chunk.type==="key",time:Math.round(chunk.timestamp/1000),data});
    }
  });
  const total=duration*FPS;
  try{
    encoder.configure(config);
    for(let i=0;i<total;i++){
      checkCancel(signal);
      if(failure)throw failure;
      renderer.draw(i/FPS);
      const stamp=Math.round(i*1e6/FPS);
      const frame=new VideoFrame(canvas,{timestamp:stamp,duration:Math.round((i+1)*1e6/FPS)-stamp});
      try{encoder.encode(frame,{keyFrame:i%FPS===0})}finally{frame.close()}
      // Bound encoder and GPU queue sizes. Yield so the stop button works.
      if(i%4===0||encoder.encodeQueueSize>6){
        progress(i/total);
        await new Promise(r=>setTimeout(r,0));
        checkCancel(signal);
        if(encoder.encodeQueueSize>6)await encoder.flush();
      }
    }
    await encoder.flush();
    checkCancel(signal);
    if(failure)throw failure;
    if(packets.length!==total)throw Error("The encoder dropped a frame. No video was saved.");
    const blob=movie(packets,duration);
    progress(1);
    return blob;
  }finally{if(encoder.state!=="closed")encoder.close()}
}
