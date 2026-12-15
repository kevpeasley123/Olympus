import * as T from "three";
import {colors, positionAt, sceneAt, type SceneObject, type SceneOutput, type Shot} from "./armoryOutputs";

const W=1280,H=720;
const palette={paper:"#f3f3ee",muted:"#9bacbe",accent:"#e7c991"};
const rad=(degrees:number)=>degrees*Math.PI/180;

function surface(width:number,height:number){
  const canvas=document.createElement("canvas");
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{alpha:false});
  if(!ctx)throw Error("No local canvas is available.");
  return ctx;
}

// Stable sampling keeps successive frames free from temporal noise.
function randomSource(){
  let seed=3171701;
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
}
function backdrop(orbital:boolean){
  const ctx=surface(W,H),random=randomSource();
  const gradient=ctx.createRadialGradient(610,310,50,610,330,765);
  gradient.addColorStop(0,"#17334c");
  gradient.addColorStop(.45,"#0c1b31");
  gradient.addColorStop(1,"#040914");
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,W,H);
  if(orbital){
    for(let i=0;i<1600;i++){
      const x=random()*W,y=random()*H;
      const strength=random()**4;
      ctx.fillStyle="rgba(212,233,255,"+(.1+strength*.54)+")";
      ctx.beginPath();
      ctx.arc(x,y,.35+strength*random()*.92,0,2*Math.PI);
      ctx.fill();
    }
  }else{
    ctx.fillStyle="rgba(166,201,227,.21)";
    for(let x=0;x<W;x+=32)for(let y=100;y<610;y+=32)ctx.fillRect(x,y,1.6,1.6);
  }
  const shade=ctx.createLinearGradient(0,0,0,H);
  shade.addColorStop(0,"rgba(4,10,21,.94)");
  shade.addColorStop(.22,"rgba(4,10,21,0)");
  shade.addColorStop(.73,"rgba(4,10,21,0)");
  shade.addColorStop(1,"rgba(4,10,21,.96)");
  ctx.fillStyle=shade;
  ctx.fillRect(0,0,W,H);
  return ctx.canvas;
}

function geometry(shape:SceneObject["shape"]){
  switch(shape){
    case "sphere":return new T.SphereGeometry(1,64,40);
    case "ring":return new T.TorusGeometry(.88,.12,24,96);
    case "cylinder":return new T.CylinderGeometry(.84,.84,1.8,64);
    case "cone":return new T.ConeGeometry(.95,2,64);
    case "box":return new T.BoxGeometry(1.55,1.55,1.55);
  }
}

function halo(){
  const size=256,canvas=document.createElement("canvas");
  canvas.width=size;canvas.height=size;
  const ctx=canvas.getContext("2d")!;
  const grad=ctx.createRadialGradient(128,128,0,128,128,128);
  grad.addColorStop(0,"rgba(255,255,226,1)");
  grad.addColorStop(.22,"rgba(255,219,145,.92)");
  grad.addColorStop(.29,"rgba(255,167,85,.42)");
  grad.addColorStop(.5,"rgba(255,130,50,.12)");
  grad.addColorStop(1,"rgba(255,105,25,0)");
  ctx.fillStyle=grad;ctx.fillRect(0,0,size,size);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

// Continuous surface detail in object space. No remote image or model assets.
function starSurface(){
  return new T.ShaderMaterial({
    vertexShader:`varying vec3 localPosition;
      varying float facing;
      void main(){
        localPosition=position;
        facing=max(0.,(normalMatrix*normal).z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec3 localPosition;
      varying float facing;
      float hash(vec3 p){
        p=fract(p*.1031);
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float noise(vec3 p){
        vec3 q=floor(p),u=fract(p);
        u=u*u*(3.-2.*u);
        vec4 x=mix(vec4(hash(q),hash(q+vec3(0,1,0)),hash(q+vec3(0,0,1)),hash(q+vec3(0,1,1))),
          vec4(hash(q+vec3(1,0,0)),hash(q+vec3(1,1,0)),hash(q+vec3(1,0,1)),hash(q+1.)),u.x);
        vec2 y=mix(x.xz,x.yw,u.y);
        return mix(y.x,y.y,u.z);
      }
      void main(){
        vec3 p=localPosition*5.;
        float t=.44*noise(p)+.3*noise(p*3.)+.26*noise(p*8.);
        vec3 color=mix(vec3(1.,.23,.035),vec3(1.,.94,.66),clamp(.58*facing+.95*t-.24,0.,1.));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
}

interface VisibleObject {object:SceneObject;mesh:T.Mesh;glow?:T.Sprite}
interface Label {text:string; x:number; y:number; radius:number; color:string}
interface Rect {x:number;y:number;w:number;h:number}
function labels(ctx:CanvasRenderingContext2D,items:Label[]){
  ctx.save();
  ctx.font="500 21px Segoe UI, sans-serif";
  ctx.textAlign="left";ctx.textBaseline="middle";
  // Distinct moving objects get a stable color key instead of labels
  // that jump across the diagram as the bodies pass one another.
  const named=items.filter(item=>item.text);
  if(named.length>0&&named.length<=6&&new Set(named.map(x=>x.color)).size===named.length
      &&named.every(x=>ctx.measureText(x.text).width<120)&&items.every(x=>x.radius<=82)){
    named.forEach((item,i)=>{
      const y=134+39*i;
      ctx.fillStyle=item.color;
      ctx.beginPath();ctx.arc(64,y,6,0,2*Math.PI);ctx.fill();
      ctx.fillStyle=palette.paper;ctx.fillText(item.text,84,y);
    });
    ctx.restore();
    return;
  }
  const rects:Rect[]=[];
  for(const item of items){
    if(!item.text)continue;
    const w=ctx.measureText(item.text).width+26,h=36;
    const dir=item.x<W/2?-1:1;
    const choices:Rect[]=[];
    for(const side of [dir,-dir])for(const rise of [-1,1]){
      const x=item.x+side*(item.radius+28)-(side===1?0:w);
      const y=item.y+rise*(item.radius+15)-h/2;
      choices.push({x,y,w,h});
    }
    const area=choices.find(a=>a.x>20&&a.x+w<W-20&&a.y>84&&a.y+h<595
      &&!rects.some(b=>a.x<b.x+b.w+6&&a.x+a.w+6>b.x&&a.y<b.y+b.h+6&&a.y+h+6>b.y)
      &&!items.some(b=>b.x+b.radius>a.x&&b.x-b.radius<a.x+w&&b.y+b.radius>a.y&&b.y-b.radius<a.y+h));
    if(!area)continue;
    rects.push(area);
    const x=area.x>item.x?area.x:area.x+w,y=area.y+h/2;
    const theta=Math.atan2(y-item.y,x-item.x);
    ctx.beginPath();ctx.moveTo(item.x+Math.cos(theta)*(item.radius+4),item.y+Math.sin(theta)*(item.radius+4));
    ctx.lineTo(x,y);ctx.strokeStyle=item.color;ctx.lineWidth=1.2;ctx.stroke();
    ctx.fillStyle="rgba(6,16,29,.94)";ctx.beginPath();ctx.roundRect(area.x,area.y,w,h,8);ctx.fill();
    ctx.fillStyle=item.color;ctx.fillText(item.text,area.x+13,y);
  }
  ctx.restore();
}

function caption(ctx:CanvasRenderingContext2D,scene:SceneOutput,shot:Shot,index:number,progress:number){
  ctx.save();
  ctx.fillStyle=palette.paper;
  ctx.font="36px Georgia, serif";
  ctx.fillText(scene.data.title,56,62,1050);
  ctx.textAlign="right";ctx.fillStyle=palette.accent;
  ctx.font="18px Consolas, monospace";
  ctx.fillText(String(index+1).padStart(2,"0")+" / "+String(scene.data.shots.length).padStart(2,"0"),W-56,59);
  ctx.fillStyle="#839db044";ctx.fillRect(56,86,W-112,1);
  ctx.textAlign="center";ctx.fillStyle=palette.paper;
  ctx.font="500 27px Segoe UI, sans-serif";
  const lines:string[]=[];
  let line="";
  for(const word of shot.caption.trim().split(/\s+/)){
    const next=line?line+" "+word:word;
    if(line&&ctx.measureText(next).width>1120){lines.push(line);line=word}
    else line=next;
  }
  lines.push(line);
  const gap=lines.length>2?30:36;
  lines.forEach((value,i)=>ctx.fillText(value,W/2,648+(i-(lines.length-1)/2)*gap,1120));
  const step=(W-112+8)/scene.data.shots.length;
  for(let i=0;i<scene.data.shots.length;i++){
    const x=56+i*step;
    ctx.fillStyle="#7590a450";ctx.fillRect(x,694,step-8,3);
    ctx.fillStyle=palette.accent;ctx.fillRect(x,694,(step-8)*(i<index?1:i===index?progress:0),3);
  }
  ctx.restore();
}

// Chromium may retain a lost WebGL canvas for the entire page lifetime.
// Keep at most one idle context, stripped of previous scene state. The
// visible 2D preview and the encoded frames are always owned by the caller.
let idle:T.WebGLRenderer|undefined;
function discard(gl:T.WebGLRenderer){
  gl.dispose();
  if(!gl.getContext().isContextLost())gl.forceContextLoss();
}
function releaseIdle(){
  if(idle)discard(idle);
  idle=undefined;
}
if(typeof window!=="undefined")window.addEventListener("pagehide",releaseIdle);
if(import.meta.hot)import.meta.hot.dispose(()=>{
  window.removeEventListener("pagehide",releaseIdle);
  releaseIdle();
});
function acquire(){
  const previous=idle;
  idle=undefined;
  if(previous){
    if(!previous.getContext().isContextLost())return previous;
    discard(previous);
  }
  return new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:"low-power"});
}
function release(gl:T.WebGLRenderer){
  if(idle||gl.getContext().isContextLost()){discard(gl);return}
  gl.renderLists.dispose();
  gl.setRenderTarget(null);
  gl.resetState();
  gl.setSize(1,1,false);
  gl.clear();
  idle=gl;
}

export function createSceneRenderer(canvas:HTMLCanvasElement,scene:SceneOutput){
  canvas.width=W;canvas.height=H;
  const ctx=canvas.getContext("2d",{alpha:false});
  if(!ctx)throw Error("Preview canvas is unavailable.");
  const gl=acquire();
  gl.setSize(W,H,false);
  const stage=new T.Scene();
  const camera=new T.OrthographicCamera(-W/2,W/2,H/2,-H/2,.1,150);
  const world=new T.Vector3();
  const glow=halo();
  const active:VisibleObject[]=[];
  const buffers:T.BufferGeometry[]=[],materials:T.Material[]=[];
  const geometries=new Map<SceneObject["shape"],T.BufferGeometry>();
  const backgrounds=new Map<boolean,HTMLCanvasElement>();
  let shot:Shot|undefined,pixels=1,disposed=false,sky:HTMLCanvasElement;
  function clear(){
    stage.clear();active.length=0;
    for(const mat of materials)mat.dispose();
    for(const geo of buffers)geo.dispose();
    buffers.length=0;materials.length=0;
  }
  function prepare(next:Shot){
    clear();shot=next;
    const orbital=next.objects.some(o=>o.orbit);
    if(!backgrounds.has(orbital))backgrounds.set(orbital,backdrop(orbital));
    sky=backgrounds.get(orbital)!;
    const core=next.objects.find(o=>o.color==="gold"&&o.shape==="sphere"&&!o.to&&!o.orbit
      && next.objects.some(p=>p.orbit?.center.every((v,i)=>v===o.at[i])));
    const key=new T.DirectionalLight(0xfff4e1,core ? .86 : 2.5);
    key.position.set(5,8,4);
    const rim=new T.DirectionalLight(0xb6dfff,1.65);
    rim.position.set(-7,4,-6);
    stage.add(key,rim,new T.HemisphereLight(0xe0eeff,0x334267,1.02));
    if(core){
      const light=new T.PointLight(0xffebdb,7.8,0,2);
      light.position.set(...core.at);stage.add(light);
    }
    camera.up.set(0,1,0);
    if(next.view==="overhead"){camera.position.set(0,40,0);camera.up.set(0,0,-1)}
    else if(next.view==="front")camera.position.set(0,0,40);
    else camera.position.set(11,21,32);
    camera.lookAt(0,0,0);camera.updateMatrixWorld();
    // Fit the swept volume once so movement never causes camera pumping.
    const bounds=new T.Box2();
    const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0);
    const up=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
    for(const object of next.objects){
      const radius=object.size*(object.shape==="sphere"?1:1.36);
      const pad=new T.Vector2(radius,radius);
      for(const t of [0,1]){
        world.set(...positionAt(object,t));
        const center=new T.Vector2(world.dot(right),world.dot(up));
        bounds.expandByPoint(center.clone().add(pad));bounds.expandByPoint(center.sub(pad));
      }
      if(object.orbit){
        const [x,,z]=object.orbit.center;
        const r=Math.hypot(object.at[0]-x,object.at[2]-z);
        const points:T.Vector3[]=[];
        for(let i=0;i<=160;i++){
          const theta=i*Math.PI/80;
          const p=new T.Vector3(x+r*Math.cos(theta),object.at[1],z+r*Math.sin(theta));
          points.push(p);
          const center=new T.Vector2(p.dot(right),p.dot(up));
          bounds.expandByPoint(center.clone().add(pad));bounds.expandByPoint(center.sub(pad));
        }
        const path=new T.BufferGeometry().setFromPoints(points);
        const line=new T.LineBasicMaterial({color:colors[object.color],opacity:.59,transparent:true,depthWrite:false});
        buffers.push(path);materials.push(line);
        stage.add(new T.Line(path,line));
      }
      let geo=geometries.get(object.shape);
      if(!geo){geo=geometry(object.shape);geometries.set(object.shape,geo)}
      const material=object===core?starSurface():new T.MeshStandardMaterial({
        color:colors[object.color],metalness:.08,roughness:.54,emissive:colors[object.color],emissiveIntensity:.045
      });
      materials.push(material);
      const mesh=new T.Mesh(geo,material);
      mesh.scale.setScalar(object.size);
      stage.add(mesh);
      const item:VisibleObject={object,mesh};
      if(object===core){
        const mat=new T.SpriteMaterial({map:glow,blending:T.AdditiveBlending,opacity:.68,depthWrite:false});
        materials.push(mat);item.glow=new T.Sprite(mat);
        item.glow.scale.setScalar(object.size*8);
        stage.add(item.glow);
      }
      active.push(item);
    }
    const size=bounds.getSize(new T.Vector2()),center=bounds.getCenter(new T.Vector2());
    pixels=Math.min(280,990/size.x,426/size.y);
    camera.left=center.x-W/2/pixels;camera.right=center.x+W/2/pixels;
    camera.top=center.y+338/pixels;camera.bottom=camera.top-H/pixels;
    camera.updateProjectionMatrix();
  }
  function draw(time:number){
    if(disposed||gl.getContext().isContextLost())throw Error("The 3D preview stopped. Reopen it to try again.");
    const frame=sceneAt(scene,time);
    if(frame.shot!==shot)prepare(frame.shot);
    const captions:Label[]=[];
    for(const {mesh,object,glow} of active){
      mesh.position.set(...positionAt(object,frame.progress));
      mesh.rotation.y=rad((object.spin??0)*frame.progress);
      glow?.position.copy(mesh.position);
      world.copy(mesh.position).project(camera);
      captions.push({text:object.label??"",x:(world.x+1)*W/2,y:(1-world.y)*H/2,radius:pixels*object.size,
        color:"#"+colors[object.color].toString(16).padStart(6,"0")});
    }
    gl.render(stage,camera);
    ctx!.drawImage(sky,0,0);ctx!.drawImage(gl.domElement,0,0);
    labels(ctx!,captions);
    caption(ctx!,scene,frame.shot,frame.index,frame.progress);
  }
  return {draw,dispose(){
    if(disposed)return;
    disposed=true;clear();
    for(const g of geometries.values())g.dispose();
    glow.dispose();release(gl);
    backgrounds.clear();geometries.clear();
  }};
}
