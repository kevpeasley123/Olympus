import {unavailableUsage} from "../services/usage";
import {usageManagementFixture} from "../services/usageManagementFixture";
import {usageFixture} from "../services/usageFixture";
import {createRoot} from "react-dom/client";
import {useState} from "react";

import {UsageSummary} from "../components/panels/UsageSummary";

import {EngineSettings} from "../components/panels/EngineSettings";

import type {UsageSnapshot} from "../services/usage";

import "../styles.css";



let calls = 0;
const routingFixture=new URLSearchParams(location.search).has("routing");
const routeSettings:Record<string,string>={"briefing.provider.v1":"codex","briefing.workflow.v1":"investigative","chatMemory.provider.v1":"claude-code"};
const routeWrites:unknown[]=[];
const routeFailures={nextSave:false};
Object.assign(window,{routeSettings,routeWrites,routeFailures});

Object.assign(window, {__TAURI_INTERNALS__: {invoke: async (command: string,args?:{settings?:Record<string,string>}) => {

  if(routingFixture){
    if(command==="load_engine_settings")return {...routeSettings};
    if(command==="save_settings"){if(routeFailures.nextSave){routeFailures.nextSave=false;throw new Error("Synthetic settings save failure");}routeWrites.push(args?.settings);Object.assign(routeSettings,args?.settings);return;}
    if(command==="codex_subscription_authorization")return {statement:"Synthetic account confirmation",confirmed:true,email:"fixture@example.invalid"};
    if(command==="claude_subscription_authorization")return {statement:"Synthetic account confirmation",confirmedAt:"2026-11-08T17:00:00Z",email:"fixture@example.invalid"};
  }

  if(command !== "engine_status") throw new Error(`Unexpected fixture command: ${command}`);

  calls++;

  if(calls > 1) throw new Error("Synthetic inspection failure");

  return [{engine:"claude-code",name:"Claude Code",version:"2.1.74 (Claude Code)",executable:"C:/Synthetic/Claude/claude.exe",

    signIn:{state:"subscription",plan:"max"},selection:"explicit executable override",observedAt:"2026-01-01T00:00:00Z",

    billing:{state:"unknown",detail:"Paid overage has not been verified."},

    capabilities:{streaming:true,structuredOutput:true,ephemeral:true,source:"Synthetic CLI fixture; no inference."}}];

}}});

const synthetic = usageFixture(new URLSearchParams(location.search).has("fresh"));
if(new URLSearchParams(location.search).has("passive")) {
 const claude=synthetic.find(s=>s.provider==="Claude")!;
 claude.source="Claude Code statusline (passive local)";
 claude.observedAt=new Date().toISOString();
 claude.status="ready";
 claude.windows=[{label:"5-hour window",remaining:{value:89.875,unit:"%",period:"5 hours"},resetsAt:new Date(Date.now()+3000).toISOString()},{label:"Weekly window",remaining:{value:90,unit:"%",period:"7 days"},resetsAt:new Date(Date.now()+10000).toISOString()}];
 claude.balance=null;
}
if(new URLSearchParams(location.search).has("historical")) {
 const claude=synthetic.find(s=>s.provider==="Claude")!;
 Object.assign(claude,{evidence:"historical",source:"https://claude.ai/settings/usage (manually observed)",observedAt:"2026-01-01T12:00:00Z",status:"ready",balance:null,ytdConsumption:null,ytdSpend:null,windows:[{label:"Weekly window — last observed",remaining:{value:90,unit:"%",period:"7 days"},resetsAt:null}],detail:"Historical snapshot, not current usage. Observation time is approximate. Reset unknown; absolute token allowance unknown."});
}
if (new URLSearchParams(location.search).has("fractional")) {
  const edge = new URLSearchParams(location.search).get("edge");
  const value = edge === "0" ? 0 : edge === "100" ? 100 : 95.8923154701719;
  for (const item of synthetic) for (const window of item.windows) if (window.remaining?.unit === "%") window.remaining.value = value;
}
if(new URLSearchParams(location.search).has("many")) {
 for(let i=0;i<6;i++)synthetic.push({...synthetic[i%3],provider:`Test service ${i+1}`});
}
const stateParam = new URLSearchParams(location.search).get("state");

if (stateParam && ["loading","failed","unsupported","disconnected"].includes(stateParam)) {

 for (const item of synthetic) {

  item.status = stateParam as UsageSnapshot["status"];

  if (stateParam !== "failed") {item.observedAt=null; item.windows=[]; item.balance=null; item.ytdConsumption=null; item.ytdSpend=null;}

 }

}

const telemetryCalls: string[]=[];
Object.assign(window,{telemetryCalls});
const telemetryApi={available:true,async read(provider:string){telemetryCalls.push(provider);await new Promise(resolve=>setTimeout(resolve,150));const base=unavailableUsage.find(s=>s.provider===provider)!;return provider==="Claude"?{...base,status:"unsupported" as const,detail:"Use the account usage page"}:telemetryCalls.filter(p=>p===provider).length>1?{...base,status:"failed" as const,detail:"Synthetic connection failure"}:{...base,status:"ready" as const,observedAt:new Date().toISOString(),balance:provider==="ElevenLabs"?{value:72000,unit:"characters",period:"Current billing period remaining"}:null,windows:[{label:"5-hour window",remaining:{value:72,unit:"%",period:"5 hours"},resetsAt:null}]};}};
const populated = location.search.includes("populated");
function NavigationFixture(){
 const [active,setActive]=useState(true);
 return <><button onClick={()=>setActive(!active)}>Switch workspace</button>
   <UsageSummary layout="dock" telemetryApi={telemetryApi} autoRefresh active={active}/>
 </>;
}

createRoot(document.getElementById("root")!).render(<main style={{maxWidth:740,margin:"24px auto",padding:20}}>

  <p className="eyebrow">Synthetic acceptance · no provider calls</p><h2>Olympus usage &amp; engines</h2>

  <section className="command-brief" style={{maxWidth:380}}><h3>Mission brief</h3><p>No active missions reported.</p></section>
  {location.search.includes("navigation")?<NavigationFixture/>:<UsageSummary layout={new URLSearchParams(location.search).has("dock")?"dock":"widget"} telemetryApi={telemetryApi} managementApi={usageManagementFixture} previewLabel="Synthetic usage fixture / no provider calls" snapshots={populated ? synthetic : undefined}/>}

  <section className="preferences-section" style={{marginTop:24}}><EngineSettings/></section>

</main>);
