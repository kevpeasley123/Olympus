/** Typed data only. Nothing in a reply can supply code, remote assets, paths,
 * renderer options, file names or the authority to open a preview. */
export type OutputKind="scene"|"table";
export type Point=[number,number,number];
export const colors={gold:0xffb44d,blue:0x61aaff,teal:0x34dec1,coral:0xff745e,ivory:0xf8ebcd,slate:0x8b9fca};
const shapes=["sphere","box","ring","cylinder","cone"] as const;
const views=["front","angle","overhead"] as const;
export interface SceneObject {
  shape:typeof shapes[number]; color:keyof typeof colors; at:Point; size:number;
  label?:string; to?:Point; orbit?:{center:Point;degrees:number}; spin?:number;
}
export interface Shot {caption:string;seconds:number;view:typeof views[number];objects:SceneObject[]}
export interface SceneData {title:string;shots:Shot[]}
export interface TableData {title:string;columns:string[];rows:(string|number)[][]}
export type SceneOutput={kind:"scene";data:SceneData;duration:number};
export type TableOutput={kind:"table";data:TableData};
export type ArmoryOutput=SceneOutput|TableOutput;
export const formatNames={scene:"3D explainer",table:"Data table"};

function check(condition:unknown,reason:string):asserts condition {
  if(!condition)throw Error(reason);
}
function record(obj:unknown,keys:string[]):asserts obj is Record<string,unknown>{
  check(obj&&typeof obj==="object"&&!Array.isArray(obj)
    &&Object.keys(obj).every(k=>keys.includes(k)),"Unexpected field or data type.");
}
function line(value:unknown,max:number,empty=false):asserts value is string {
  check(typeof value==="string"&&(empty||value.trim().length>0)&&value.length<=max
    &&!/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value),"Keep text on a single line and within its length limit.");
}
function inRange(n:unknown,min:number,max:number):n is number {
  return typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
}
function point(v:unknown):asserts v is Point {
  check(Array.isArray(v)&&v.length===3&&inRange(v[0],-3.5,3.5)&&inRange(v[1],-2.5,2.5)&&inRange(v[2],-2.5,2.5),
    "Use an [x,y,z] position in the scene bounds.");
}
function object(value:unknown):asserts value is SceneObject {
  record(value,["at","to","orbit","shape","size","color","spin","label"]);
  point(value.at);
  check(shapes.some(k=>k===value.shape)&&Object.keys(colors).some(k=>k===value.color),"Unknown shape or color.");
  check(inRange(value.size,0.08,1.4),"Size must be between 0.08 and 1.4.");
  if(value.label!==undefined)line(value.label,22);
  if(value.spin!==undefined)check(inRange(value.spin,-1080,1080),"Spin is out of range.");
  if(value.to!==undefined)point(value.to);
  if(value.orbit!==undefined){
    check(value.to===undefined,"Choose straight or orbital motion for each object.");
    record(value.orbit,["center","degrees"]);
    point(value.orbit.center);
    check(inRange(value.orbit.degrees,-1080,1080),"Orbit sweep is out of range.");
  }
}
function shot(value:unknown):asserts value is Shot {
  record(value,["caption","seconds","view","objects"]);
  line(value.caption,112);
  check(inRange(value.seconds,2,10)&&Number.isInteger(value.seconds),"Use 2 to 10 whole seconds per shot.");
  check(views.some(k=>k===value.view),"Unknown camera view.");
  check(Array.isArray(value.objects)&&value.objects.length>0&&value.objects.length<=12,"Use 1 to 12 objects per shot.");
  for(const item of value.objects)object(item);
}

export function readOutput(kind:OutputKind,source:string):ArmoryOutput {
  check(source.length<=131072&&new TextEncoder().encode(source).length<=131072,"The preview exceeds 128 KiB.");
  let data:unknown;
  try{data=JSON.parse(source)}catch{throw Error("The preview needs a complete JSON document.")}
  if(kind==="scene"){
    record(data,["title","shots"]);
    line(data.title,52);
    check(Array.isArray(data.shots)&&data.shots.length>0&&data.shots.length<=6,"Use 1 to 6 shots.");
    const shots:Shot[]=[];
    let duration=0;
    for(const value of data.shots){shot(value);shots.push(value);duration+=value.seconds}
    check(duration<=36,"Limit the video to 36 seconds.");
    return {kind,data:{title:data.title,shots},duration};
  }
  check(kind==="table","Unsupported preview format.");
  record(data,["title","columns","rows"]);
  line(data.title,52);
  check(Array.isArray(data.columns)&&data.columns.length>0&&data.columns.length<=10,"Use 1 to 10 columns.");
  const columns:string[]=[];
  for(const value of data.columns){line(value,48);columns.push(value)}
  check(new Set(columns.map(v=>v.trim().toLowerCase())).size===columns.length,"Use distinct column names.");
  check(Array.isArray(data.rows)&&data.rows.length>0&&data.rows.length<=200,"Use 1 to 200 rows.");
  const rows:(number|string)[][]=[];
  for(const row of data.rows){
    check(Array.isArray(row)&&row.length===columns.length,"Each row needs a cell for every column.");
    for(const value of row)if(!Number.isFinite(value))line(value,500,true);
    rows.push(row);
  }
  return {kind,data:{title:data.title,columns,rows}};
}

/** Defend against formula interpretation, including leading spaces and
 * compatibility characters. The displayed table keeps the original values. */
export function asCsv({data}:TableOutput){
  function cell(value:string|number){
    const prefix=typeof value==="string"&&/^[=+@-]/.test(value.normalize("NFKC").trimStart())?"'":"";
    return '"'+prefix+String(value).replace(/"/g,'""')+'"';
  }
  return [data.columns,...data.rows].map(row=>row.map(cell).join(",")).join("\r\n");
}

export function positionAt(o:Pick<SceneObject,"at"|"to"|"orbit">,progress:number):Point{
  const [x,y,z]=o.at;
  if(o.orbit){
    const [u,,w]=o.orbit.center;
    const a=progress*o.orbit.degrees*Math.PI/180;
    return [u+(x-u)*Math.cos(a)+(z-w)*Math.sin(a),y,w-(x-u)*Math.sin(a)+(z-w)*Math.cos(a)];
  }
  if(!o.to)return [x,y,z];
  const t=progress*progress*(3-2*progress);
  return [x+(o.to[0]-x)*t,y+(o.to[1]-y)*t,z+(o.to[2]-z)*t];
}

export function sceneAt(scene:SceneOutput,time:number){
  let elapsed=Math.max(0,Math.min(scene.duration,time));
  for(const [index,shot] of scene.data.shots.entries()){
    if(elapsed<shot.seconds||index===scene.data.shots.length-1){
      return {shot,index,progress:elapsed/shot.seconds};
    }
    elapsed-=shot.seconds;
  }
  throw Error("Scene contains no shots.");
}

// Only one terminal, fenced data block can become a candidate. Invalid data
// stays inspectable. Model text never becomes executable markup.
export function outputFromAnswer(answer:string){
  if(!answer.includes("```olympus-")||answer.length>200000)return null;
  const normalized=answer.trimEnd().replace(/\r\n/g,"\n");
  const parts=normalized.split("```");
  if(parts.length!==3||parts[2]!==""||parts[0]&&!parts[0].endsWith("\n"))return null;
  const match=/^olympus-(scene|table)\n([\s\S]*)\n$/.exec(parts[1]);
  if(!match)return null;
  const kind=match[1] as OutputKind;
  const source=match[2].trim();
  const prose=parts[0].trimEnd();
  try{return {prose,kind,source,output:readOutput(kind,source),error:""}}
  catch(error){return {prose,kind,source,output:null,error:error instanceof Error?error.message:"Unsupported output."}}
}

// Operator-opened synthetic examples. Circular periods obey T² ∝ r³.
// Radii and periods use illustration units. Object sizes are illustrative.
function planets(flip:boolean):SceneObject[]{
  return [
    {shape:"sphere",color:"gold",size:.44,at:[0,0,0],spin:42},
    {shape:"sphere",color:"blue",size:.19,at:[1.5,0,0],label:"Inner",orbit:{center:[0,0,0],degrees:360}},
    {shape:"sphere",color:"teal",size:.23,at:[flip?-2.3811:2.3811,0,0],label:"Outer",orbit:{center:[0,0,0],degrees:180}},
  ];
}
export const sceneDemo:SceneData={
  title:"Why the inner planet laps the outer one",
  shots:[
    {seconds:4,view:"angle",caption:"Both planets orbit the same star. The blue one has a shorter path.",objects:planets(false)},
    {seconds:4,view:"overhead",caption:"Closer to the star, it also moves faster. Watch it complete a full orbit.",objects:planets(true)},
    {seconds:4,view:"angle",caption:"In this pair, one trip around the inner orbit takes half as long as the outer one.",objects:planets(false)},
  ]
};
export const tableDemo:TableData={
  title:"Storyboard review",
  columns:["Shot","View","Seconds","Purpose"],
  rows:[["Opening","Angle",4,"Compare the paths"],["Motion","Overhead",4,"Watch one full lap"],["Result","Angle",4,"Compare the periods"]]
};
