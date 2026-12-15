import type {SourceAccess} from "./sourceActivity";
import type {TrackedProject} from "../types";
import type {VaultGraphNode} from "./vaultGraph";
import type {AgentEvent} from "./agentEvents";

export {starPositions} from "./starPositions";
export type ArtifactKind = "project" | "folder" | "note" | "file";
export interface Artifact {
  id:string;
  label:string;
  kind:ArtifactKind;
  /** Display path relative to a known root. Never a file-open capability. */
  location:string;
  parent?:string;
  projectId?:string;
  noteId?:string;
  worktree?:string;
  changedFiles?:number;
  head?:string;
}
export interface ArtifactStep {
  asset:Artifact;
  state:"requested" | "read" | "edited" | "failed" | "unknown";
  event:AgentEvent;
}
type Project=Pick<TrackedProject,"id"|"name"|"path"|"notePath"|"linkedWorktrees">;
type Note=Pick<VaultGraphNode,"id"|"title">;
const slashes=(s:string)=>s.split("\\").join("/");
const valid=(s:string)=>s.length>0&&s.length<2048&&!/[:\u0000-\u001f]/.test(s)&&
  s.split("/").every(segment=>!!segment&&!segment.startsWith(".")&&!/[. ]$/.test(segment));
const leaf=(s:string)=>s.slice(s.lastIndexOf("/")+1);
const parentPath=(s:string)=>s.includes("/")?s.slice(0,s.lastIndexOf("/")):"";
const folderId=(space:string,path:string)=>"folder:"+space+"/"+path;
function noteAsset(path:string,title?:string):Artifact {
  return {id:"note:"+path,label:title||leaf(path),kind:"note",location:path,
    parent:parentPath(path)?folderId("vault",parentPath(path)):undefined};
}

type Root={project:Project;root:string;tree?:Artifact};
const rootPath=(s:string)=>slashes(s).replace(/^\/\/\?\/(?=[a-z]:\/)/i,"").replace(/\/+$/,"")+"/";
const spaceFor=(id:string)=>id==="vault"?"%76ault":encodeURIComponent(id);
function treeKey(root:string){
  let hash=2166136261;
  for(const c of /^[a-z]:\//i.test(root)?root.toLowerCase():root)
    hash=Math.imul(hash^c.charCodeAt(0),16777619);
  return (hash>>>0).toString(36);
}
function projectRoots(projects:readonly Project[]){
  const roots:Root[]=[];
  const keys=new Set<string>(),ambiguous=new Set<string>();
  for(const project of projects){
    if(!project.path)continue;
    roots.push({project,root:rootPath(project.path)});
    for(const row of project.linkedWorktrees??[]){
      if(!row.path)continue;
      const root=rootPath(row.path);
      const id="tree:"+spaceFor(project.id)+":"+treeKey(root);
      if(keys.has(id))ambiguous.add(id);
      keys.add(id);
      const label=row.branch==="detached HEAD"?"Detached · "+row.head:row.branch||leaf(root.slice(0,-1));
      roots.push({project,root,tree:{id,kind:"folder",projectId:project.id,label,location:label,
        parent:"project:"+project.id,changedFiles:row.changedFiles,head:row.head}});
    }
  }
  return {roots:roots.sort((a,b)=>b.root.length-a.root.length),ambiguous};
}

// Vault tool paths are root-relative. For coding work, accept only absolute paths
// below a known project root and resolve nested projects to the closest root.
export function assetForStep(event:AgentEvent,projects:readonly Project[],index=projectRoots(projects)):ArtifactStep|null{
  if(!event.path||event.subagent)return null;
  const path=slashes(event.path).replace(/^\/\/\?\/(?=[a-z]:\/)/i,"");
  const vault=event.tool==="mcp__olympus__read_vault_note";
  const read=vault||event.tool==="Read";
  const edit=["Edit","Write","MultiEdit","NotebookEdit"].includes(event.tool??"");
  if(!read&&!edit)return null;
  let state:ArtifactStep["state"];
  if(event.kind==="source_read"&&read)state="read";
  else if(event.kind==="source_edited"&&edit)state="edited";
  else if(event.kind==="tool_failed")state="failed";
  else if(event.kind==="source_unknown")state="unknown";
  else if(event.kind===(vault?"tool_call":read?"file_read":"file_edit"))state="requested";
  else return null;
  if(vault)return valid(path)&&/\.md$/i.test(path)?{asset:noteAsset(path),state,event}:null;
  const windows=/^[a-z]:\//i.test(path);
  if(!windows&&!path.startsWith("/"))return null;
  const key=windows?path.toLowerCase():path;
  const roots=index.roots.filter(p=>p.root!=="/"&&key.startsWith(windows?p.root.toLowerCase():p.root));
  if(!roots.length||roots[0].root.length===roots[1]?.root.length)return null;
  const {project,root,tree}=roots[0];
  if(tree&&index.ambiguous.has(tree.id))return null;
  const relative=path.slice(root.length);
  if(!valid(relative))return null;
  return {state,event,asset:projectFile(project,relative,tree?.id)};
}
function projectFile(project:Project,relative:string,worktree?:string):Artifact{
  const id=worktree??spaceFor(project.id);
  return {id:"file:"+id+"/"+relative,label:leaf(relative),location:relative,kind:"file",
    worktree,projectId:project.id,parent:parentPath(relative)?folderId(id,parentPath(relative)):worktree??"project:"+project.id};
}

/** /inspect reports an immediate folder under the configured root. Match
 * that full path exactly. A display name alone cannot identify a repository. */
export function repositoryArtifact(projects:readonly Project[],root:string,folder:string,file:string){
  const relative=slashes(file);
  if(!root||!valid(relative)||!valid(folder)||/[\\/]/.test(folder))return;
  const full=slashes(root).replace(/\/+$/,"")+"/"+folder;
  const windows=/^[a-z]:\//i.test(full);
  const compare=(s:string)=>windows?s.toLowerCase():s;
  const matches=projects.filter(p=>compare(slashes(p.path).replace(/\/+$/,""))===compare(full));
  if(matches.length===1)return projectFile(matches[0],relative);
}

export type ArtifactRecord=ArtifactStep|{
  asset:Artifact;
  state:"read"|"cited"|"edited"|"failed";
  event:{id:string;agent:string;createdAt:string};
};

export function buildArtifactMap(projects:readonly Project[],notes:readonly Note[],events:readonly AgentEvent[],live?:ReadonlySet<number>,accesses:readonly SourceAccess[]=[]){
  const catalog=new Map<string,Artifact>();
  const active=new Map<string,ArtifactStep>();
  const history=new Map<string,ArtifactRecord[]>();
  const steps:ArtifactStep[]=[];
  function add(asset:Artifact) {
    if(catalog.has(asset.id))return;
    catalog.set(asset.id,asset);
    if(asset.kind==="project"||asset.changedFiles!==undefined)return;
    const space=asset.worktree??(asset.projectId?spaceFor(asset.projectId):"vault");
    for(let path=parentPath(asset.location);path;path=parentPath(path)){
      const id=folderId(space,path);
      if(catalog.has(id))break;
      catalog.set(id,{id,label:leaf(path),kind:"folder",location:path,projectId:asset.projectId,worktree:asset.worktree,
        parent:parentPath(path)?folderId(space,parentPath(path)):asset.worktree??(asset.projectId?"project:"+asset.projectId:undefined)});
    }
  }
  for(const p of projects)add({id:"project:"+p.id,kind:"project",label:p.name,location:p.name,projectId:p.id});
  const index=projectRoots(projects);
  for(const {tree} of index.roots)if(tree&&!index.ambiguous.has(tree.id))add(tree);
  for(const note of notes){
    const path=slashes(note.id);
    if(valid(path))add(noteAsset(path,note.title));
  }
  const latest=new Map<string,ArtifactStep>();
  const ended=new Set<string>();
  for(const e of events){
    if(e.subagent)continue;
    if(e.kind==="result"||e.kind==="error"){ended.add(e.runId);latest.delete(e.runId);continue;}
    const step=assetForStep(e,projects,index);
    if(!step){latest.delete(e.runId);continue;}
    steps.push(step);
    // A failed request alone cannot create a persistent file in the catalog.
    if(step.state==="read"||step.state==="edited")add(step.asset);
    if(!ended.has(e.runId)&&(!live||live.has(e.id)))latest.set(e.runId,step);
  }
  // Roll up exact paths after indexing, so a later success can make an
  // earlier failed request inspectable without fabricating a file.
  const records:ArtifactRecord[]=[...steps];
  for(const [i,entry] of accesses.entries()){
    // Session observations have no claim to a live agent run. Pulse links
    // derived from engine events already have a durable history row.
    if(entry.agentEventId!==undefined||!entry.sourceId)continue;
    let asset=entry.target;
    if(asset?.projectId&&!catalog.has("project:"+asset.projectId))continue;
    if(!asset&&entry.sourceId.startsWith("note:")){
      const path=entry.sourceId.slice(5);
      if(valid(path)&&/\.md$/i.test(path))asset=noteAsset(path);
    }
    if(!asset||entry.sourceId!==asset.id)continue;
    if(entry.success&&entry.operation!=="cite")add(asset);
    if(!catalog.has(asset.id))continue;
    const state=!entry.success?"failed":entry.operation==="cite"?"cited":entry.operation==="edit"?"edited":"read";
    const createdAt=new Date(performance.timeOrigin+entry.at).toISOString();
    records.push({asset,state,event:{id:"session-"+entry.at+"-"+i,agent:entry.actor,createdAt}});
  }
  if(accesses.length)records.sort((a,b)=>Date.parse(a.event.createdAt)-Date.parse(b.event.createdAt));
  for(const step of records){
    let id:string|undefined=step.asset.id;
    while(id){
      const rows=history.get(id)??[];
      rows.unshift(step);
      history.set(id,rows);
      id=catalog.get(id)?.parent;
    }
  }
  for(const p of projects){
    const project=catalog.get("project:"+p.id);
    const note=p.notePath&&catalog.get("note:"+slashes(p.notePath));
    if(project&&note)project.noteId=note.id;
  }
  const writers=new Set<string>(),conflicts=new Set<string>();
  for(const step of latest.values()){
    if(step.state==="requested"&&step.event.kind==="file_edit"){
      if(writers.has(step.asset.id))conflicts.add(step.asset.id);
      writers.add(step.asset.id);
    }
    const old=active.get(step.event.agent);
    if(!old||old.event.id<step.event.id)active.set(step.event.agent,step);
  }
  return {assets:[...catalog.values()],catalog,steps,active,history,conflicts};
}
export type ArtifactMap=ReturnType<typeof buildArtifactMap>;

/** Only the live listener can nominate a pulse. Polls and backfills are history. */
export function liveTransitions(){
  const seen=new Set<number>();
  return (steps:readonly ArtifactStep[],live:ReadonlySet<number>)=>{
    const now=Date.now();
    for(const id of seen)if(!live.has(id))seen.delete(id);
    return steps.filter(({event,state})=>{
      if(!live.has(event.id)||seen.has(event.id))return false;
      seen.add(event.id);
      const age=now-Date.parse(event.createdAt);
      return age>=-1000&&age<10000&&(state==="read"||state==="edited"||state==="failed");
    });
  };
}
