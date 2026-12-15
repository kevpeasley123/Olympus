import {PANTHEON_FIGURES} from "./pantheonFigureState";
import * as T from "three";
import { accessSnapshot, type SourceAccess } from "./sourceActivity";

import { projectRadius, tints as palette } from "./orbitPalette";
import type { OrbitKind } from "./orbitGraph";

export const GALAXY_RADIUS = 181;

export interface GalaxyAsset { id:string; label:string; section?:string; kind?:OrbitKind; projectSize?:number; neighbors?:readonly string[] }
import {starPositions} from "./starPositions";

/** Real assets and observed interactions share one rotating coordinate frame. */
export function buildPantheonGalaxy(scene:T.Scene,figureScene=scene) {
  const group=new T.Group(); group.name="Pantheon galaxy";scene.add(group);
  let seed = 72431;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const count = 2400, positions = new Float32Array(count * 3), colors = new Float32Array(count * 3);
  const color = new T.Color();
  for (let i = 0; i < count; i++) {
    const radius = GALAXY_RADIUS * (i % 4 === 0 ? .92 + random() * .08 : Math.pow(random(), .50)), azimuth = random() * Math.PI * 2;
    const latitude = 2 * random() - 1, radial = Math.sqrt(1 - latitude * latitude);
    positions.set([radius * radial * Math.cos(azimuth), radius * latitude, radius * radial * Math.sin(azimuth)], i * 3);
    color.set(i % 7 === 0 ? 0xe7bf78 : 0x8cb7d1).multiplyScalar((.50 + random() * .68) * (1 - .20 * Math.pow(radius / GALAXY_RADIUS, 4)));
    colors.set([color.r, color.g, color.b], i * 3);
  }
  // A fixed permutation gives 40% of the ambient stars a varied size and glow.
  // Keep the original positions and quiet majority so the named clusters remain distinct.
  const variation = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const enhanced = (i * 197) % count < count * .4;
    const size = enhanced ? 1.35 + ((i * 73 + 19) % 101) / 100 * .75 : 1;
    variation.set([size, random() * Math.PI * 2, .65 + random() * .45], i * 3);
  }
  // Separate deterministic values avoid making every larger star equally bright.
  const glow = Float32Array.from({length: count}, (_, i) => (i * 197) % count < count * .4
    ? 1.2 + ((i * 137 + 53) % 101) / 100 * .65 : 1);
  const dustGeometry = new T.BufferGeometry();
  dustGeometry.setAttribute("glow", new T.BufferAttribute(glow, 1));
  dustGeometry.setAttribute("variation", new T.BufferAttribute(variation, 3));
  dustGeometry.setAttribute("position", new T.BufferAttribute(positions, 3));
  dustGeometry.setAttribute("color", new T.BufferAttribute(colors, 3));
  const dustMaterial = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexColors: true, transparent: true, depthTest: true, depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec3 variation; attribute float glow; uniform float time;
      varying vec3 tint; varying float shimmer; varying float enhanced;
      void main() {
        tint=color*glow;
        enhanced=step(1.01,variation.x);
        float phase=variation.y;
        shimmer=enhanced>0. ? .92+.08*sin(time*variation.z+phase)*sin(time*variation.z*.43+phase*1.7) : 1.;
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        // Extra sprite space holds the faint halo, not a larger solid core.
        gl_PointSize=clamp(3.3*700./max(200.,-p.z),2.2,5.2)*variation.x*mix(1.,2.,enhanced);
      }`,
    fragmentShader: `
      varying vec3 tint; varying float shimmer; varying float enhanced;
      void main() {
        vec2 uv=(gl_PointCoord-.5)*2.;
        float r2=dot(uv,uv);
        float quiet=1.-smoothstep(.05,1.,sqrt(r2));
        // Concentrated light and exponential falloff avoid a visible circular rim.
        float core=exp(-r2*60.);
        float halo=.18*exp(-r2*10.);
        float rays=.09*(exp(-abs(uv.x)*70.-abs(uv.y)*9.)+exp(-abs(uv.y)*70.-abs(uv.x)*9.));
        float light=mix(quiet,core+halo+rays,enhanced);
        vec3 hue=mix(tint,mix(tint,vec3(1.),.35*core),enhanced);
        gl_FragColor=vec4(hue,light*.31*shimmer);
      }`,
  });
  group.add(new T.Points(dustGeometry, dustMaterial));
  const field=new T.Group();group.add(field);
  // Batch the selectable lights into a single draw, even with a large vault.
  // Anchor objects retain identities for picking and for agent trajectories.
  const assets=new Map<string,T.Object3D>();
  const lights=new T.BufferGeometry();
  const luminous=new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,
    blending:T.AdditiveBlending,
    uniforms:{focus:{value:-1}},
    vertexShader:`
      attribute vec3 tint; attribute float size; attribute float ordinal; attribute float form;
      varying vec3 shade; varying float selected; varying float body;
      uniform float focus;
      void main() {
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        selected=1.-step(.25,abs(ordinal-focus));
        body=form;
        float depth=smoothstep(535.,870.,-p.z);
        float diameter=size*(abs(body-1.)<.5?mix(1.04,.96,depth):mix(1.13,.89,depth));
        gl_PointSize=mix(diameter,max(diameter,34.),selected);
        shade=tint*mix(1.08,.63,depth);
      }`,
    fragmentShader:`
      varying vec3 shade; varying float selected; varying float body;
      void main(){
        vec2 uv=(gl_PointCoord-.5)*2.;
        float d=length(uv);
        // Perspective interpolation may perturb a categorical value by one ULP.
        float r=body>1.5?abs(uv.x)+abs(uv.y):d;
        float halo=exp(-d*d*6.);
        float core=1.-smoothstep(.13,.29,r);
        float ring=1.-smoothstep(.015,.058,abs(d-.71));
        vec3 color=mix(shade,vec3(.93,1.,1.),.44*core);
        float alpha=.26*halo+core;
        if(abs(body-1.)<.5){
          float rim=1.-smoothstep(.011,.042,abs(d-.38));
          float disc=1.-smoothstep(.36,.395,d);
          float glint=exp(-155.*dot(uv+.15,uv+.15));
          float shadow=smoothstep(-.33,.27,uv.x*.7+uv.y*.71);
          color=shade*(.85-.55*shadow+.47*rim)+vec3(1.,.84,.56)*(.65*glint+.19*rim);
          alpha=.35*halo+.69*disc+.53*rim+.45*glint;
        }
        gl_FragColor=vec4(mix(color,vec3(1.,.93,.75),selected*ring),max(alpha,selected*ring));
      }`
  });
  const stars=new T.Points(lights,luminous);
  stars.name="Orbit objects";stars.frustumCulled=false;stars.renderOrder=4;field.add(stars);
  let coords=new T.Float32BufferAttribute([],3);
  let locations=starPositions([]);
  let orbitAngle=0,previousTime=0;
  // A rigid, inclined orbit preserves every offset in a memory cluster.
  // Precompute both axes and use one sin/cos pair for the whole field.
  const paths:{asset:T.Object3D;start:T.Vector3;quarter:T.Vector3}[]=[];
  const normal=new T.Quaternion().setFromAxisAngle(new T.Vector3(.93,.37,0).normalize(),.54);
  function moveStars(angle:number){
    const c=Math.cos(angle),s=Math.sin(angle);
    for(const {asset,start,quarter} of paths){
      const p=asset.position.copy(start).multiplyScalar(c).addScaledVector(quarter,s);
      coords.setXYZ(asset.userData.index,p.x,p.y,p.z);
    }
    coords.needsUpdate=true;
  }
  const isActor=(id:string)=>id.startsWith("agent:")||id.startsWith("actor:");
  let metadata=new Map<string,GalaxyAsset>();
  function syncLights(){
    const sections=new Map<string,string>();
    for(const [id,asset] of metadata)if(!isActor(id)&&asset.section)sections.set(id,asset.section);
    locations=starPositions([...assets.keys()].filter(id=>!isActor(id)),locations,sections);
    const tints:number[]=[],sizes:number[]=[],indices:number[]=[],forms:number[]=[];
    const counts=new Map<string,number>();
    for(const [id,group] of sections)if(id!==group)counts.set(group,(counts.get(group)??0)+1);
    paths.length=0;
    for(const [id,asset] of assets){
      if(isActor(id))continue;
      const point=locations.get(id)!;
      paths.push({asset,start:new T.Vector3(point.x,point.y,0).applyQuaternion(normal),
        quarter:new T.Vector3(-point.y,point.x,0).applyQuaternion(normal)});
      const item=metadata.get(id);
      const type=item?.kind??id.split(":",1)[0];
      const groupSize=counts.get(item?.section??id)??0;
      const size=type==="project"?4.18*projectRadius(item?.projectSize??groupSize):
        type==="decision"?24:type==="folder"||type==="tree"?19:type==="file"?12:
        type==="note"?(groupSize>48?9:14):16;
      forms.push(type==="project"?1:type==="decision"?2:0);
      const color=Object.prototype.hasOwnProperty.call(palette,type)?palette[type as OrbitKind]:palette.tool;
      new T.Color(color).toArray(tints,tints.length);
      asset.userData.index=indices.length;
      indices.push(indices.length);
      sizes.push(size);
    }
    lights.dispose();
    coords=new T.Float32BufferAttribute(new Float32Array(indices.length*3),3);
    lights.setAttribute("position",coords);
    lights.setAttribute("tint",new T.Float32BufferAttribute(tints,3));
    lights.setAttribute("form",new T.Float32BufferAttribute(forms,1));
    lights.setAttribute("size",new T.Float32BufferAttribute(sizes,1));
    lights.setAttribute("ordinal",new T.Float32BufferAttribute(indices,1));
    moveStars(orbitAngle);
  }
  // A fixed allocation and one draw call. Connections are quiet, undirected
  // and separate from time-limited pulses recording real work.
  const limit=48;
  const lines=new T.BufferGeometry();
  const vertices=new T.Float32BufferAttribute(new Float32Array(limit*6),3);
  lines.setAttribute("position",vertices);
  const relations=new T.LineSegments(lines,new T.LineBasicMaterial({
    color:0x9ddafa,transparent:true,opacity:.56,depthWrite:false,depthTest:false
  }));
  relations.name="Selected connections";relations.visible=false;
  relations.frustumCulled=false;relations.renderOrder=3;field.add(relations);
  let previousFocus:string|undefined|null;
  function connect(id:string|undefined|null){
    let count=0;
    const point=id&&locations.has(id)&&assets.get(id)?.position;
    if(id&&point){
      for(const related of metadata.get(id)?.neighbors??[]){
        const other=locations.has(related)&&assets.get(related)?.position;
        if(!other||related===id)continue;
        vertices.setXYZ(count++,point.x,point.y,point.z);
        vertices.setXYZ(count++,other.x,other.y,other.z);
        if(count===limit*2)break;
      }
    }
    relations.material.opacity=.56*Math.min(1,Math.sqrt(18/Math.max(1,count)));
    lines.setDrawRange(0,count);vertices.needsUpdate=true;
    relations.visible=count!==0;
  }
  const segments=12;
  const pulses=Array.from({length:6},()=>{
    const material=new T.LineBasicMaterial({color:new T.Color(3.8,2.3,1.1),transparent:true,depthTest:false});
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(new Float32Array((segments+1)*3),3));
    const line=new T.Line(geometry,material);line.visible=false;line.frustumCulled=false;
    const tip=new T.Mesh(new T.SphereGeometry(2,8,6),new T.MeshBasicMaterial({color:new T.Color(4,3,1.8),depthTest:false}));
    tip.visible=false;field.add(line,tip);
    return {material,line,tip};
  });
  let lastAssets:readonly GalaxyAsset[]|undefined,lastAccess:readonly SourceAccess[]|undefined;
  function update(time:number, items:readonly GalaxyAsset[], reduced:boolean,focus?:string|null,hovered=false,currentSteps?:ReadonlySet<number>) {
    dustMaterial.uniforms.time.value=time;
    const access=accessSnapshot();
    if(lastAssets!==items || lastAccess!==access) {
      metadata=new Map(items.map(item=>[item.id,item]));
      const visible=new Map(items.map(item=>[item.id,item.label]));
      for(const event of access) {
        if(!visible.has("agent:"+event.actor))visible.set("actor:"+event.actor,event.actor);const destination=event.sourceId??"source:"+event.source;
        if(!visible.has(destination))visible.set(destination,event.source);
      }
      let changed=false;
      for(const [id] of assets)if(!visible.has(id)){assets.delete(id);changed=true;}
      for(const [id,label] of visible){
        const item=assets.get(id);
        if(item){item.name=label;continue;}
        const anchor=new T.Object3D();
        anchor.name=label;
        if(isActor(id))anchor.position.set(0,164,0);
        assets.set(id,anchor);changed=true;
      }
      if(changed||lastAssets!==items)syncLights();
      previousFocus=undefined;relations.visible=false;
      lastAssets=items;lastAccess=access;
    }
    group.rotation.set(.08,time*Math.PI*2/64,-.12);
    // Cancel the dust transform. A pointer holds the selectable shell still
    // without stopping the background or an agent's actual work.
    field.quaternion.copy(group.quaternion).invert();
    const moving=!hovered&&!reduced&&time>previousTime;
    if(moving){
      orbitAngle+=(time-previousTime)*Math.PI*2/60;
      moveStars(orbitAngle);
    }
    previousTime=time;
    if(previousFocus!==focus||(focus&&moving)){connect(focus);previousFocus=focus}
    field.updateWorldMatrix(true,false);
    luminous.uniforms.focus.value=assets.get(focus??"")?.userData.index??-1;
    for(const figure of PANTHEON_FIGURES){
      const anchor=assets.get("agent:"+figure.agent)??assets.get("actor:"+figure.agent);
      if(anchor){
        const avatar=figureScene.getObjectByName('Pantheon figures')?.getObjectByName(figure.name);
        if(avatar)avatar.getWorldPosition(anchor.position);
        else anchor.position.set(...figure.station);
        // Start above the pedestal so a descending line clears the nameplate.
        anchor.position.y+=31;
        anchor.position.x-=Math.sign(anchor.position.x)*21;
        field.worldToLocal(anchor.position);
      }
    }
    const now=performance.now();
    pulses.forEach(({line,material,tip},index)=>{
      const event=access[index];
      const age=event?(now-event.at)/1000:Infinity;
      line.visible=age>=0 && age<2.6 &&
        (event.agentEventId===undefined||currentSteps?.has(event.agentEventId)===true);
      tip.visible=line.visible && !reduced;
      if(!line.visible)return;
      const from=(assets.get("agent:"+event.actor)??assets.get("actor:"+event.actor))!.position,to=assets.get(event.sourceId??"source:"+event.source)!.position;
      const progress=reduced?1:Math.min(1,age/.85);
      const amplitude=Math.min(2,from.distanceTo(to)*.015);
      const vertices=line.geometry.getAttribute("position") as T.BufferAttribute;
      for(let i=0;i<=segments;i++){
        const t=progress*i/segments;
        const ripple=reduced?0:Math.sin(Math.PI*i/segments)*Math.sin(i*4.7)*amplitude;
        vertices.setXYZ(i,from.x+(to.x-from.x)*t,from.y+(to.y-from.y)*t+ripple,from.z+(to.z-from.z)*t);
      }
      tip.position.copy(from).lerp(to,progress);
      vertices.needsUpdate=true;
      if(event.success&&event.operation==="edit")material.color.setRGB(1.1,2.8,3.8);
      else if(event.success)material.color.setRGB(3.8,2.3,1.1);
      else material.color.setRGB(2.1,.4,.2);
      tip.material.color.copy(material.color);
      material.opacity=Math.min(1,(2.6-age)/.8);
    });
  }
  const world=new T.Vector3();
  function position(id:string){
    const asset=assets.get(id);
    return asset?field.localToWorld(world.copy(asset.position)):undefined;
  }
  function pick(ray:T.Raycaster,preferred?:string) {
    let closest:GalaxyAsset|undefined,limit=Infinity;
    for(const [id,item] of assets){
      if(isActor(id))continue;
      world.copy(item.position).applyMatrix4(field.matrixWorld);
      const distance=ray.ray.distanceToPoint(world);
      const node=metadata.get(id);
      const radius=id.startsWith("project:")?Math.max(12,projectRadius(node?.projectSize??0)*.9):8;
      if(id===preferred&&distance<radius+3)return metadata.get(id)??{id,label:item.name};
      if(distance<limit&&distance<radius){
        limit=distance;closest=metadata.get(id)??{id,label:item.name};
      }
    }
    return closest;
  }
  return {group,update,pick,position,particleCount:count,count:()=>assets.size,activePulses:()=>pulses.filter(p=>p.line.visible).length};
}
