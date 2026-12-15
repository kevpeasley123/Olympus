// Each ring has a fixed set of separated addresses. Reserve existing slots on
// updates, so a new file cannot move the target beneath the operator's mouse.
// Overflow subdivides the gaps without increasing WebGL draw calls.
interface StarPosition {x:number;y:number;slot:number;section?:string}
const rings=[{r:112,count:34},{r:134,count:41},{r:156,count:48},{r:178,count:55}];
const capacity=rings.reduce((n,r)=>n+r.count,0);
function slotPosition(slot:number):StarPosition{
  let index=slot%capacity;
  const layer=Math.floor(slot/capacity);
  const ring=rings.find(r=>{
    if(index<r.count)return true;
    index-=r.count;
    return false;
  })!;
  // Base-2 radical inverse spreads additional layers through the widest gaps.
  let offset=0,bit=0.5;
  for(let n=layer;n>0;n>>=1,bit/=2)offset+=(n&1)*bit;
  const angle=(index+offset)*Math.PI*2/ring.count+ring.r*.03;
  return {x:ring.r*Math.cos(angle),y:ring.r*Math.sin(angle),slot};
}

// Use actual thread membership for the compact view. Keep concentric slots so
// the pointer targets remain separated and never obscure the glyph.
const slots=Array.from({length:capacity},(_,i)=>slotPosition(i));
const angles=slots.map(p=>Math.atan2(p.y,p.x));
// Keep overflow in the project's own arc. A single busy project must not
// consume empty space reserved for a different one. The first layer keeps
// the separated pointer targets; deeper layers fill the spaces between rows.
function sectorSlot(center:number,half:number,project:boolean,start:number,occupied:Set<number>){
  const target=center+(project?0:((start%1009)/1009-.5)*half*1.7);
  const limit=Math.cos(half);
  let slot=-1,best=Infinity;
  for(let i=0;i<capacity;i++){
    if(occupied.has(i))continue;
    if(!project&&Math.cos(angles[i]-center)<limit)continue;
    const penalty=project&&Math.abs(Math.hypot(slots[i].x,slots[i].y)-156)>1?1:0;
    const cost=1-Math.cos(angles[i]-target)+penalty+((i+start)%capacity)*.000015;
    if(cost<best){slot=i;best=cost}
  }
  return slot;
}
function satellite(slot:number,center:number,half:number,anchor?:StarPosition):StarPosition{
  const r=anchor?Math.hypot(anchor.x,anchor.y):147;
  const theta=slot*2.399963229728653;
  const distance=Math.sqrt(.22+.78*((slot*.75487766624669)%1));
  const across=Math.sin(theta)*distance;
  const radius=r+across*(across<0?r-112:178-r);
  const angle=center+Math.cos(theta)*distance*half;
  return {x:radius*Math.cos(angle),y:radius*Math.sin(angle),slot};
}
export function starPositions(ids:readonly string[],prior?:ReadonlyMap<string,StarPosition>,
    sections:ReadonlyMap<string,string>=new Map()){
  const result=new Map<string,StarPosition>();
  const occupied=new Set<number>();
  const fresh:string[]=[];
  for(const id of ids){
    const point=prior?.get(id);
    if(point&&point.section===sections.get(id)){result.set(id,point);occupied.add(point.slot);}
    else fresh.push(id);
  }
  const rank=(id:string)=>id.startsWith("project:")?0:id.startsWith("folder:")?1:id.startsWith("file:")?2:3;
  fresh.sort((a,b)=>rank(a)-rank(b)||(a<b?-1:a>b?1:0));
  const groups=[...new Set(sections.values())].sort();
  const span=Math.PI*2/Math.max(1,groups.length);
  const centers=new Map(groups.map((group,i)=>{
    const old=prior?.get(group);
    return [group,old?Math.atan2(old.y,old.x):span*i+2.31];
  }));
  let overflow=capacity;
  const half=Math.min(.455,span*.46);
  let layer=0,filled=0;
  for(const id of fresh){
    let hash=2166136261;
    for(const c of id)hash=Math.imul(hash^c.charCodeAt(0),16777619);
    hash=Math.imul(hash^(hash>>>16),0x7feb352d)>>>0;
    const group=sections.get(id);
    const center=group?centers.get(group):undefined;
    if(center!==undefined){
      const project=id.startsWith("project:");
      let slot=sectorSlot(center,half,project,hash,occupied);
      if(slot===-1){
        while(occupied.has(overflow))overflow++;
        slot=overflow++;
      }
      occupied.add(slot);
      const point=slot<capacity?slotPosition(slot):satellite(slot,center,half,result.get(group!));
      point.section=group;
      result.set(id,point);
      if(project)centers.set(id,Math.atan2(point.y,point.x));
      continue;
    }
    // A stride coprime with capacity visits every slot in the ring set.
    const start=id.startsWith("project:")?capacity-55+hash%55:hash%capacity;
    let slot=layer*capacity+start;
    while(occupied.has(slot)){
      if(++filled===capacity){layer++;filled=0;}
      slot=layer*capacity+(slot+37)%capacity;
    }
    filled=0;
    occupied.add(slot);
    result.set(id,slotPosition(slot));
  }
  return result;
}
