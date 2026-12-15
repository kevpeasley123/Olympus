import {guideExample} from "../../services/skillFile";
import {useEffect, useMemo, useRef, useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {isTauriRuntime} from "../../services/launcher";
import {Modal} from "../Modal";
import {asCsv,formatNames,readOutput,sceneDemo,tableDemo,sceneAt,
  type ArmoryOutput,type OutputKind,type SceneOutput,type outputFromAnswer} from "../../services/armoryOutputs";
import "./outputPreview.css";

type Candidate=NonNullable<ReturnType<typeof outputFromAnswer>>;
type Renderer=ReturnType<typeof import("../../services/sceneRenderer").createSceneRenderer>;

async function moviePayload(blob:Blob){
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(",")[1]);
    reader.onerror=()=>reject(Error("Could not prepare this video for saving."));
    reader.readAsDataURL(blob);
  });
}

function SaveButton({output,movie}:{output:ArmoryOutput;movie?:Blob}){
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  async function save(){
    if(saving)return;
    setSaving(true);setError("");setMessage("");
    try{
      const table=output.kind==="table"?asCsv(output):"";
      if(!table&&!movie)throw Error("Prepare the movie before saving.");
      if(isTauriRuntime()){
        const payload=movie?await moviePayload(movie):table;
        const saved=await invoke<boolean>("save_armory_export",{kind:output.kind,payload});
        setMessage(saved?"Saved a new file.":"Save cancelled.");
      }else{
        const url=URL.createObjectURL(movie??new Blob(["\ufeff",table],{type:"text/csv;charset=utf-8"}));
        const a=document.createElement("a");
        a.href=url;a.download=movie?"Olympus.webm":"Olympus.csv";
        try{a.click();setMessage("Download requested.")}
        finally{setTimeout(()=>URL.revokeObjectURL(url),60000)}
      }
    }catch(e){setError(String(e))}finally{setSaving(false)}
  }
  return <div className="output-save">
    {message&&<span role="status">{message}</span>}
    {error&&<span role="alert">{error}</span>}
    <button className="output-primary" disabled={saving} onClick={()=>void save()}>
      {saving?"Saving…":output.kind==="table"?"Save CSV":"Save WebM"}
    </button>
  </div>;
}

function Movie({output}:{output:SceneOutput}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const scene=useRef<Renderer|null>(null);
  const pending=useRef<AbortController|null>(null);
  const cursor=useRef(0);
  const [time,setTime]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState("");
  const [progress,setProgress]=useState<number|null>(null);
  const [movie,setMovie]=useState<Blob>();
  const encoding=progress!==null;
  useEffect(()=>{
    let live=true;
    void import("../../services/sceneRenderer").then(({createSceneRenderer})=>{
      if(!live||!canvas.current)return;
      scene.current=createSceneRenderer(canvas.current,output);
      scene.current.draw(0);setReady(true);
    }).catch(()=>{if(live)setError("This device could not open the 3D preview. Check graphics support and try reopening it.")});
    return ()=>{
      live=false;pending.current?.abort();pending.current=null;
      scene.current?.dispose();scene.current=null;
    };
  },[output]);
  function seek(t:number){
    try{scene.current?.draw(t);cursor.current=t;setTime(t)}
    catch(e){setPlaying(false);setError(String(e));setReady(false)}
  }
  useEffect(()=>{
    if(!playing||!ready||encoding)return;
    const start=performance.now()-cursor.current*1000;
    let id=0;
    function step(now:number){
      const t=Math.max(0,Math.min(output.duration,(now-start)/1000));
      seek(t);
      if(t>=output.duration)setPlaying(false);
      else id=requestAnimationFrame(step);
    }
    id=requestAnimationFrame(step);
    return ()=>cancelAnimationFrame(id);
  },[playing,ready,encoding,output]);
  async function prepare(){
    if(!scene.current||pending.current||!canvas.current)return;
    const control=new AbortController();
    pending.current=control;
    setPlaying(false);setProgress(0);setError("");
    try{
      const {encodeMovie}=await import("../../services/sceneVideo");
      if(control.signal.aborted||!scene.current||!canvas.current)return;
      const file=await encodeMovie(canvas.current,scene.current,output.duration,control.signal,setProgress);
      if(!control.signal.aborted)setMovie(file);
    }catch(e){if(!control.signal.aborted)setError(String(e))}
    finally{
      if(pending.current===control){
        pending.current=null;setProgress(null);seek(cursor.current);
      }
    }
  }
  return <>
    <canvas aria-label={output.data.title} ref={canvas} className="output-frame"/>
    {!ready&&!error&&<p role="status">Opening 3D preview…</p>}
    {error&&<p role="alert">{error}</p>}
    {ready&&<div className="output-transport">
      {encoding?<><progress aria-label="Preparing video" max={1} value={progress}/>
        <span>{Math.round(progress*100)}%</span>
        <button onClick={()=>pending.current?.abort()}>Cancel export</button>
      </>:<>
        <button onClick={()=>{if(!playing&&time>=output.duration)seek(0);setPlaying(!playing)}}>{playing?"Pause":"Play"}</button>
        <input type="range" min={0} max={output.duration} step={.01} value={time}
          aria-label="Video time" onChange={e=>{setPlaying(false);seek(e.currentTarget.valueAsNumber)}}/>
        <span>{time.toFixed(1)} / {output.duration}s</span>
        {movie?<SaveButton output={output} movie={movie}/>:<button className="output-primary" onClick={()=>void prepare()}>Prepare video</button>}
      </>}
    </div>}
    <p className={encoding?"output-foot":"output-caption-accessible"}>{encoding?"Encoding on this computer. No file has been written.":ready?
      sceneAt(output,time).shot.caption:"Silent 3D explainer"}</p>
  </>;
}

function OutputContent({output}:{output:ArmoryOutput}){
  if(output.kind==="scene")return <Movie output={output}/>;
  const {columns,rows}=output.data;
  return <>
    <div className="output-grid" tabIndex={0}>
      <table><thead><tr>{columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
    <div className="output-transport">
      <span>{rows.length} rows · {columns.length} columns</span>
      <SaveButton output={output}/>
    </div>
    <p className="output-foot">CSV export protects formula-like text with a leading apostrophe.</p>
  </>;
}

export function OutputPreview({output,close,sample=false}:{output:ArmoryOutput;close:()=>void;sample?:boolean}){
  return <Modal open title={output.data.title} showTitle={false} className="output-dialog" onClose={close}>
    <section className="output-studio">
      <header><div>
        <span>{sample?"Built-in example":"Local preview"} · {output.kind==="scene"?`Silent video · 720p · ${output.duration}s`:"CSV table"}</span>
        {output.kind==="table"&&<h2>{output.data.title}</h2>}
      </div><button onClick={close} aria-label="Close preview">Close</button></header>
      <OutputContent output={output}/>
    </section>
  </Modal>;
}

export function WorkedExample({instructions,format,choose,disabled}:{instructions:string;format?:OutputKind;choose?:(kind:OutputKind)=>void;disabled?:boolean}){
  const sample=useMemo(()=>guideExample(instructions),[instructions]);
  const [open,setOpen]=useState(false);
  const fallback=!choose&&format&&sample?.output?.kind!==format?<DemoButton kind={format}/>:null;
  if(!sample)return fallback;
  if(!sample.output)return <><p className="armory-needs-tools">Example unavailable. {sample.error}</p>{fallback}</>;
  return <>{fallback}<section className="armory-guide-example">
    <div><strong>{sample.output.data.title}</strong><small>From this guide · {formatNames[sample.kind]}</small></div>
    <button type="button" className="armory-edit" disabled={disabled} onClick={()=>setOpen(true)}>Preview worked example</button>
    {choose&&format!==sample.kind&&<button type="button" className="armory-edit" disabled={disabled} onClick={()=>choose(sample.kind)}>Use this format</button>}
    {open&&<OutputPreview output={sample.output} close={()=>setOpen(false)}/>}
  </section></>;
}

export function DemoButton({kind}:{kind:OutputKind}){
  const [preview,setPreview]=useState<ArmoryOutput|null>(null);
  return <>
    <button type="button" className="armory-edit" onClick={()=>setPreview(readOutput(kind,JSON.stringify(kind==="scene"?sceneDemo:tableDemo)))}>
      Try {formatNames[kind]} example
    </button>
    {preview&&<OutputPreview output={preview} sample close={()=>setPreview(null)}/>}
  </>;
}

export function OutputOffer({candidate}:{candidate:Candidate}){
  const [open,setOpen]=useState(false);
  const {kind,output,source,error}=candidate;
  return <section className="output-offer">
    {output?<><strong>{output.data.title}</strong>
      <span>{kind==="scene"?"Scene data · video not yet rendered":"Table data · ready for review"}</span>
      <button onClick={()=>setOpen(true)}>{kind==="scene"?"Preview 3D explainer":"Preview data table"}</button>
      {open&&<OutputPreview output={output} close={()=>setOpen(false)}/>}</>
      :<p>Preview unavailable. {error}</p>}
    <details><summary>View source data</summary><pre>{source}</pre></details>
  </section>;
}
