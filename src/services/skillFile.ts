import {outputFromAnswer} from "./armoryOutputs";

/** A guide can carry one local data example. Appended references cannot
 * nominate it. A preview never evaluates the rest of the guide. */
export function guideExample(document:string){
  if(!document.includes("## Worked example")||bytes(document)>131072)return null;
  const main=document.replace(/\r\n?/g,"\n").split(/^## Reference · /m,1)[0];
  const sections=main.split(/^## Worked example[ \t]*$/m);
  if(sections.length!==2||sections[0].includes("```olympus-"))return null;
  const sample=sections[1].trim();
  return sample.startsWith("```olympus-")?outputFromAnswer(sample):null;
}

/** Local import hints only. Read a small, flat subset of Markdown frontmatter.
 * Imported content has no effect until the operator reviews it and saves.
 * Do not evaluate tags, aliases, templates, URLs, nested mappings or scripts. */
export interface SkillHint {
  name:string;
  description:string;
  examples:string[];
  needsTools:boolean;
}

const bytes=(s:string)=>new TextEncoder().encode(s).length;
const clean=(value:unknown,max:number)=>
  typeof value==="string"&&bytes(value)<=max&&!/[\p{Cc}\p{Cf}]/u.test(value) ? value.trim() : "";

/** The operator picked both documents. Never follow links or retain paths. */
export function appendReference(body:string,label:string,reference:string):string{
  const name=clean(label,180);
  if(!name||/[\\/]/.test(name)||!/\.(?:md|txt|pdf)$/i.test(name))
    throw Error("Choose a document with a short, plain file name.");
  if(!body.trim()||!reference.trim())throw Error("Both documents need readable text.");
  const heading="## Reference · "+name;
  if(body.trim()===reference.trim()||body.split(/\r?\n/).some(line=>line.toLowerCase()===heading.toLowerCase()))
    throw Error("This reference is already present. Use a different name for a different document.");
  const combined=body+"\n\n"+heading+"\n\n"+reference;
  if(bytes(combined)>131072)throw Error("The combined instructions exceed 128 KiB. Paste a shorter excerpt.");
  return combined;
}

function scalar(input:string,limit:number):string{
  const raw=input.trim();
  if(raw.startsWith('"')){
    try{return clean(JSON.parse(raw),limit)}catch{return ""}
  }
  if(raw.startsWith("'")){
    if(!/^'(?:[^']|'')*'$/.test(raw))return "";
    return clean(raw.slice(1,-1).replace(/''/g,"'"),limit);
  }
  if(/^[&*!#>{}\[\]|%@]/.test(raw))return "";
  return clean(raw.replace(/\s+#.*$/,""),limit);
}

export function readSkillFile(document:string):SkillHint|null {
  const header=document.slice(0,8192).replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  if(!header.startsWith("---\n"))return null;
  const lines=header.split("\n");
  const end=lines.indexOf("---",1);
  if(end<2||end>120)return null;
  const fields=new Map<string,string>();
  let examples:string[]=[];
  let needsTools=/(?:^|[ (\x60])(?:\.\/)?(?:scripts|bin)\/[^\s]+/im.test(document.slice(0,131072));
  for(let i=1;i<end;i++){
    const hit=/^([a-zA-Z][\w-]*):(?:\s+(.*))?$/.exec(lines[i]);
    if(!hit)continue;
    const key=hit[1].toLowerCase().replace(/_/g,"-");
    const value=(hit[2]??"").trim();
    const children:string[]=[];
    while(i+1<end && (/^\s/.test(lines[i+1])||!lines[i+1]))children.push(lines[++i].trim());
    if(["allowed-tools","tools","dependencies","requires","hooks","scripts"].includes(key)){
      if((value&&value!=="[]"&&value!=="{}")||children.some(Boolean))needsTools=true;
      continue;
    }
    if(!["name","title","description","purpose","examples"].includes(key))continue;
    if(fields.has(key))return null;
    fields.set(key,"");
    if(key==="examples"){
      if(value.startsWith("[")){
        try{
          const list:unknown=JSON.parse(value);
          if(Array.isArray(list))examples=list.map(v=>clean(v,320));
        }catch{/* Unsupported YAML leaves examples blank. */}
      }else if(!value){
        examples=children.filter(s=>s.startsWith("- ")).map(s=>scalar(s.slice(2),320));
      }
      examples=examples.filter(Boolean).slice(0,6);
    }else{
      const max=key==="name"||key==="title"?160:320;
      if(/^[>|][+-]?$/.test(value))fields.set(key,clean(children.filter(Boolean).join(" "),max));
      else fields.set(key,scalar(value,max));
    }
  }
  const name=fields.get("name")||fields.get("title")||"";
  if(!name)return null;
  return {name,description:fields.get("description")||fields.get("purpose")||"",examples,needsTools};
}

export function applySkillHint(hint:SkillHint,name:string,examples:string){
  const suggested=hint.examples.length?hint.examples:[hint.description];
  const lines:string[]=[];
  for(const line of suggested)if(bytes([...lines,line].join("\n"))<=1600)lines.push(line);
  return {
    name:!name.trim()||name.trim().toLowerCase()==="skill"?hint.name:name,
    examples:examples.trim()?examples:lines.join("\n"),
  };
}
