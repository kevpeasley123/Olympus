import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({entryPoints:["src/services/artifactStars.ts"],bundle:true,write:false,platform:"node",format:"esm"});
const {buildArtifactMap,assetForStep,liveTransitions,repositoryArtifact,starPositions}=await import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const projects=[{id:'p',path:'C:/work/One',name:'One'},{id:'p2',path:'C:/work/Two',name:'Two'},{id:'p3',path:'',name:'No repo'}];
const notes=[{id:"Research/Case/Plan.md",title:"Plan"},{id:"Design/Plan.md",title:"Plan"}];
const at=new Date().toISOString();
const requested={id:1,kind:'tool_call',tool:'mcp__olympus__read_vault_note',path:'Research\\Case\\Plan.md',runId:'r',agent:'research',createdAt:at};
const done={...requested,id:2,kind:'source_read'};
const miss={...done,id:3,kind:'tool_failed',path:'Design/Plan.md'};
const edit={...done,id:4,agent:'coding-delegate',kind:'source_edited',tool:'Edit',path:'C:\\work\\One\\src\\Plan.md'};
assert.equal(assetForStep(requested,projects).state,'requested');
assert.equal(assetForStep(done,projects).asset.id,'note:Research/Case/Plan.md');
assert.equal(assetForStep(miss,projects).state,'failed');
assert.equal(assetForStep(edit,projects).asset.id,'file:p/src/Plan.md');
assert.equal(assetForStep({...edit,path:'C:/work/Two/src/Plan.md'},projects).asset.id,'file:p2/src/Plan.md');
for(const path of ['C:/work/OneElse/a','C:/work/One/../Two/a','C:/private/f','src/config','C:/work/One/.env','C:/work/One/.git/config']){
 assert.equal(assetForStep({...edit,path},projects),null,path);
}
for(const path of ['/private/name.md','../bad.md','C:/vault/test.md','.obsidian/foo.md','a/../file.md']){
 assert.equal(assetForStep({...done,path},projects),null,path);
}
for(const event of [{...done,subagent:true},{...done,tool:'Other'},{...done,kind:'thinking'},{...done,kind:'source_edited'},{...done,tool:'read_mail_thread'}])assert.equal(assetForStep(event,projects),null);
const map=buildArtifactMap(projects,notes,[requested,done,miss,edit]);
assert(map.assets.some(x=>x.id==='folder:vault/Research/Case'));
assert(map.assets.some(x=>x.id==='folder:p/src'));
assert(!map.assets.some(x=>x.id==='file:p/src' || x.id.includes("C:/")));
assert.equal(map.assets.filter(x=>x.id===assetForStep(done,projects).asset.id).length,1);
assert.deepEqual(map.history.get('note:Research/Case/Plan.md').map(e=>e.state),['read','requested']);
assert.equal(map.active.get("coding-delegate").asset.label,'Plan.md');
assert.equal(buildArtifactMap(projects,notes,[done,{...done,id:9,kind:'result'}]).active.size,0);
const observer=liveTransitions();
const items=map.steps;
assert.equal(observer(items,new Set()).length,0,'history does not pulse');
assert.deepEqual(observer(items,new Set([1,2,3,4])).map(s=>s.state).sort(),['edited','failed','read']);
assert.equal(observer(items,new Set([1,2,3,4])).length,0,'no duplicate playback');
const stale={...done,id:6,createdAt:'2020-01-01T00:00:00Z'};
assert.equal(observer(buildArtifactMap(projects,notes,[stale]).steps,new Set([6])).length,0);
const linked=buildArtifactMap([{...projects[0],notePath:notes[0].id}],notes,[done,edit]);
assert.equal(linked.catalog.get('project:p').noteId,'note:Research/Case/Plan.md','project-to-vault shortcut is an exact note path');
assert.equal(linked.history.get('folder:p/src')[0].asset.id,'file:p/src/Plan.md');
assert.equal(linked.history.get('project:p')[0].state,'edited');
assert.equal(linked.history.get('folder:vault/Research')[0].state,'read');
assert(!linked.history.has('folder:vault/Design'));
const attempt={...edit,kind:'file_edit',id:10,runId:'a'};
const overlap={...attempt,id:11,runId:'b'};
assert.deepEqual([...buildArtifactMap(projects,[],[attempt,overlap]).conflicts],['file:p/src/Plan.md']);
assert.equal(buildArtifactMap(projects,[],[attempt,overlap,{...edit,id:12,runId:'b'}]).conflicts.size,0);
assert.equal(buildArtifactMap(projects,[],[attempt,{...overlap,kind:'file_read',tool:'Read'}]).conflicts.size,0);
assert.equal(buildArtifactMap(projects,[],[attempt,overlap],new Set([11])).active.size,1);
assert.equal(buildArtifactMap(projects,[],[attempt,overlap],new Set([11])).conflicts.size,0);
assert.equal(buildArtifactMap(projects,[],[attempt,overlap],new Set()).active.size,0);
assert.equal(buildArtifactMap(projects,notes,[done],new Set()).history.size,3);
assert.equal(buildArtifactMap(projects,notes,[done,{...done,id:5,kind:"result"},{...done,id:6}]).active.size,0);
const inspected=repositoryArtifact(projects,"C:\\work","One","src/Plan.md");
assert.equal(inspected.id,assetForStep(edit,projects).asset.id);
for(const [root,folder,file] of [['C:/work','One','../escape'],['C:/other','One','src/Plan.md'],['C:/work','OneElse','src/Plan.md'],['C:/work','One','C:/temp/unrelated.md']]){
 assert.equal(repositoryArtifact(projects,root,folder,file),undefined);
}
const inspection={actor:'Repository inspection',sourceId:inspected.id,target:inspected,source:'One/src/Plan.md',success:true,operation:'read',run:"chat",at:10};
const citation={actor:'research',sourceId:'note:Research/Case/Plan.md',source:'Research/Case/Plan.md',success:true,operation:'cite',run:'mission',at:12};
const accessMap=buildArtifactMap(projects,notes,[],new Set(),[citation,inspection]);
assert.equal(accessMap.catalog.get(inspected.id).kind,'file');
assert.equal(accessMap.history.get('project:p')[0].event.agent,'Repository inspection');
assert.equal(accessMap.history.get('note:Research/Case/Plan.md')[0].state,'cited');
assert.equal(accessMap.active.size,0);
assert.equal(accessMap.steps.length,0);
assert.equal(buildArtifactMap(projects,notes,[done],new Set(),[{...citation,agentEventId:done.id}]).history.get(citation.sourceId).length,1);
assert.equal(buildArtifactMap([],[],[],new Set(),[inspection]).catalog.size,0);
assert.equal(buildArtifactMap(projects,[],[],new Set(),[{...inspection,success:false}]).catalog.has(inspected.id),false);
const ids=Array.from({length:145},(_,i)=>(i<8?'project:':'note:')+i);
const positions=starPositions(ids);
const points=Array.from(positions.values());
assert.equal(points.length,ids.length);
for(const [i,p] of points.entries()){
  const r=Math.hypot(p.x,p.y);
  assert(r>=108&&r<=182);
  for(const q of points.slice(i+1))assert(Math.hypot(p.x-q.x,p.y-q.y)>17,'dense targets must stay separate');
}
assert.deepEqual(positions,starPositions(ids.slice().reverse()));
const added=starPositions([...ids,'file:p/src/layout.ts'],positions);
for(const id of ids)assert.deepEqual(positions.get(id),added.get(id));
assert.equal(starPositions(Array.from({length:550},(_,i)=>String(i))).size,550);
const worktrees=[
 {branch:'agent/feature',head:'a132fed4',path:'D:/tasks/A/One',changedFiles:2},
 {branch:'detached HEAD',head:'12c49a00',path:'D:/tasks/B/One',changedFiles:0}
];
const workspace={...projects[0],linkedWorktrees:worktrees};
const linkedEdit={...edit,path:'D:/tasks/A/One/src/Plan.md',id:35};
const treeMap=buildArtifactMap([workspace],[],[edit,linkedEdit,{...linkedEdit,id:36,path:'D:/tasks/B/One/src/Plan.md'}]);
const files=treeMap.assets.filter(a=>a.kind==='file');
assert.equal(files.length,3,'main, delegated and detached files must remain distinct');
const tree=treeMap.catalog.get(files[1].worktree);
assert.equal(tree.kind,'folder');
assert.equal(tree.parent,'project:p');
assert.equal(tree.changedFiles,2);
assert.equal(treeMap.catalog.get(files[1].parent).parent,tree.id);
assert.equal(treeMap.history.get(tree.id).length,1);
assert.equal(treeMap.history.get('project:p').length,3);
assert.equal(treeMap.history.get(files[0].id).length,1);
assert(!JSON.stringify(treeMap.assets).includes('tasks/'));
assert.equal(assetForStep(linkedEdit,[{...workspace,linkedWorktrees:worktrees.slice().reverse()}]).asset.id,files[1].id);
assert.equal(assetForStep({...linkedEdit,path:'D:/tasks/A/One/../outside.ts'},[workspace]),null);
assert.equal(assetForStep(linkedEdit,[workspace,{...projects[1],path:'D:/tasks/A/One'}]),null);
assert.equal(buildArtifactMap([workspace],[],[]).assets.length,3,'linked project roots need no activity');
assert.equal(assetForStep({...edit,path:'C:/work/One/src/Plan.md'},[{...projects[0],path:'\\\\?\\C:\\work\\One'}]).asset.id,files[0].id);
console.log('PASS artifact identity, roots, nested folders, terminal and helper handling, no history replay');
