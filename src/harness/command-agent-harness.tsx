import { seedAgentEvents, seedLiveAgentEvent, type AgentEvent } from "../services/agentEvents";
import { seedSkillRuns } from "../services/skillRuns";
import {AmbientDock} from "../components/panels/AmbientDock";
import {DEFAULT_VOICE_PREFERENCES} from "../services/voicePreferences";
import {usageManagementFixture} from "../services/usageManagementFixture";
import {usageFixture} from "../services/usageFixture";
import {UsageSummary} from "../components/panels/UsageSummary";
import {memoryFixture} from "../services/memoryFixture";
import modelPickerFixture from "../services/modelCatalogFixture.json";
import { OlympusArmory } from "../components/panels/OlympusArmory";
import { CommandWorkspace } from "../components/panels/CommandWorkspace";
import "@fontsource/cinzel/400.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
/**
 * Command harness: the real Command composition (catalog, capability
 * instrument, chat workspace) over synthetic data, for functional checks
 * (`?check`) and deterministic visual scenarios (`?scenario=<name>`).
 *
 * Visual-ready contract: once the scenario's state is applied, fonts are
 * loaded, the catalog has read, the instrument has painted (WebGL scene ready,
 * or the flat fallback in place) and finite CSS animations have finished,
 * `<html data-visual-ready="<scenario>">` is set. `scripts/visual-review.mjs`
 * waits for it instead of sleeping. Nothing here touches live data.
 */
import { createRoot } from "react-dom/client";
import { useEffect, useMemo, useState } from "react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { BookOpen, Network, Layers, MessageSquare } from "lucide-react";
import { BackgroundLayer } from "../components/BackgroundLayer";
import { CommandInstrument } from "../components/panels/CommandInstrument";
import { CommandAgentCatalog } from "../components/panels/CommandAgentCatalog";
import { ChatPanel } from "../components/panels/ChatPanel";
import { HeaderBar } from "../components/panels/HeaderBar";
import { ResearchVerification } from "../components/panels/ResearchVerification";
import type { CommandCatalog, CommandCatalogClient } from "../services/commandAgents";
import type { VoiceSnapshot } from "../services/realtimeVoice";
import { voiceSignal, type SignalSource } from "../services/voiceSignal";
import type { ResearchClient, ResearchRun, AgentCatalog } from "../services/researchVerification";
import type { TrackedProject, ConversationMessage } from "../types";
import { EMPTY_VAULT_GRAPH, type VaultGraphPayload } from "../services/vaultGraph";
import { runProjectRingHarness } from "../services/projectRing.harness";
import { runGlyphStateHarness } from "../services/glyphState.harness";
import { runAmbientMotionHarness } from "../services/ambientMotion.harness";
import { useCommandArmory } from "../hooks/useCommandArmory";
import { runCapabilitiesHarness } from "../services/capabilities.harness";
import { suggestionsFor, type CapabilitySnapshot, type Mission, type MissionSnapshot, type MissionStep } from "../services/capabilities";
import { useCommandView } from "../hooks/useCommandView";
import type { ChatControls } from "../components/panels/ChatHistory";
import { MemorySettings } from "../components/panels/MemorySettings";
import "../components/panels/PreferencesDialog.css";
import type { ChatSession, ConversationSummary } from "../services/conversations";
import catalogFixture from "../services/commandAgentsFixture.json";
import capabilityFixture from "../services/capabilitiesFixture.json";
import inspectionFixture from "../services/researchVerificationFixture.json";
import "../styles.css";

const params = new URLSearchParams(location.search);
export const SCENARIOS = {
  "idle": "Command at rest: catalog, aggregate armory, expanded chat ready",
  "agent-olympus": "Olympus Core selected: aggregate armory",
  "agent-research": "Research Agent lens",
  "agent-verification": "Verification Agent lens",
  "agent-coding": "Coding Delegate lens: unproven, executor unavailable",
  "domain-communications": "Communications domain revealed (the densest domain)",
  "capability-detail": "Claim Verification inspected from the Research domain",
  "chat-compact": "Compact console, instrument unobstructed",
  "chat-expanded": "Expanded chat with a conversation from this launch",
  "chats": "The chat list over the expanded conversation",
  "preferences-memory": "Preferences > Memory with saved chats and earlier chats not yet learned from",
  "mission-active": "Recorded mail-analysis mission in progress",
  "mission-research": "Recorded research verification in progress",
  "mission-complete": "Research verification finished: result ready",
  "mission-coding": "Recorded coding delegation: Hephaestus editing (add &cycle to walk assigned, working, waiting, completed)",
  "reduced-motion": "Idle with reduced motion"
} as const;
type Scenario = keyof typeof SCENARIOS;
const scenario: Scenario = (params.get("scenario") as Scenario) in SCENARIOS ? params.get("scenario") as Scenario : "idle";

let catalogScenario = "empty", reads = 0, mutations = 0, reduced = scenario === "reduced-motion";
const invoked: string[] = [];
const listeners = new Set<() => void>(); const originalMatchMedia = window.matchMedia.bind(window);
window.matchMedia = ((query: string) => query === "(prefers-reduced-motion: reduce)" ? {
  get matches() { return reduced }, addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  addListener: (f: () => void) => listeners.add(f), removeListener: (f: () => void) => listeners.delete(f)
} : originalMatchMedia(query)) as typeof window.matchMedia;

const projects: TrackedProject[] = ["Olympus", "Pokedex", "Agentic AI", "AI Learning", "Fidelity", "Obsidian", "Health App", "Fruit Organizer"].map((name, i) => ({
  id: `p${i}`, name, path: `C:/fixture/${i}`, status: i === 0 ? "active" : "watching", statusSource: "declared", promoted: null, branch: "main", lastCommit: "fixture",
  lastCommitAt: null, repoState: "git-active", recentCommits: [], sinceSessionCommits: [], linkedWorktrees: [], summary: "", vision: "", visionReviewedAt: null,
  nextStep: "", notePath: `project-${i}.md`, warnings: []
}));
const graph: VaultGraphPayload = { ...EMPTY_VAULT_GRAPH, nodes: projects.map(p => ({ id: p.notePath!, title: p.name, folder: "Projects", isProject: true, degree: 1, hop: 0 })), edges: [] };
if(params.has("star-demo")){
  projects[0].linkedWorktrees=[{path:"D:/tasks/design",branch:"workshop-layout",head:"d91b021",changedFiles:2,lastCommitAt:null}];
  const path="Research/Workshops/Field notes.md";
  graph.nodes.push({id:path,title:"Field notes",folder:"Research/Workshops",degree:1,isProject:false,hop:1});
  let id=701;
  Object.assign(window,{starDemo:(action:string)=>{
    const send=(coding:boolean,kind:AgentEvent["kind"],summary:string)=>seedLiveAgentEvent({
      id:id++,createdAt:new Date().toISOString(),kind,summary,detail:null,subagent:false,
      runId:coding?"workbench":"workshop",engine:"claude",agent:coding?"coding-delegate":"research",
      path:kind==="result"?null:coding?"C:/fixture/0/src/layout.ts":path,
      tool:kind==="result"?null:coding?"Edit":"mcp__olympus__read_vault_note"
    });
    if(action==="request")send(false,"tool_call","Requested read of Field notes.md");
    if(action==="read")send(false,"source_read","Read Field notes.md");
    if(action==="edit")send(true,"source_edited","Edited layout.ts");
    if(action==="fail")send(false,"tool_failed","Could not read Field notes.md");
    if(action==="done"){send(true,"result","Finished");send(false,"result","Finished");}
  }});
}
for (let i = 0; i < (params.has("dense-vault") ? 112 : 32); i++) { const id = `note-${i}.md`; graph.nodes.push({ id, title: `Synthetic note ${i}`, folder: "Research", isProject: false, degree: 1, hop: 1 }); graph.edges.push({ from: projects[i % projects.length].notePath!, to: id }); }
// Synthetic, deliberately lopsided project. No vault paths or saved text.
if(params.has("orbit-history")){
  projects[0].nextStep="Check the spoken update against a current source.";
  const sessions=Array.from({length:156},(_,i)=>({
    id:"Sessions/Entry "+i+".md",category:"session" as const,
    title:["Brief wording","Reading speed","Voice sample","Activity lights","Navigation","Project scope","Tool review"][i%7]+" "+i,
    projectNotes:[projects[0].notePath!],recordedAt:"2026-"+(10+i%3)+"-"+String(i%27+1).padStart(2,"0")
  }));
  graph.orbit={omitted:32,notes:[...sessions,
    {id:"Decisions/Voice.md",excerptRevision:"a".repeat(64),title:"Use the short version",category:"decision",projectNotes:[projects[0].notePath!],recordedAt:"2026-12-13"},
    {id:"Research/Crossing.md",title:"Shared research",category:"research",projectNotes:[projects[0].notePath!, projects[1].notePath!],recordedAt:null},
    {id:"Research/Proof.md",title:"Listening test",category:"research",projectNotes:[projects[0].notePath!],recordedAt:"2026-12-10"},
    {id:"Research/Plan.md",title:"Preview the route",category:"research",projectNotes:[projects[0].notePath!],recordedAt:"2026-11-18"},
    {id:"Decisions/Trace.md",title:"Show only confirmed reads",category:"decision",projectNotes:[projects[0].notePath!],recordedAt:"2026-12-08"}
  ],links:[
    {from:"Decisions/Voice.md",to:sessions[0].id,kind:"corrects"},
    {from:"Decisions/Voice.md",to:"Research/Proof.md",kind:"derived"},
    ...[7,14,21,28,35,42,49,56].map(i=>({from:sessions[i].id,to:"Decisions/Voice.md",kind:"wiki" as const})),
    ...[4,11,18,25,32,39,46,53,60,67,74,81].map(i=>({from:sessions[i].id,to:"Research/Plan.md",kind:"derived" as const})),
    ...[3,10,17,24,31,38,45,52].map(i=>({from:sessions[i].id,to:"Decisions/Trace.md",kind:"derived" as const})),
    {from:"Decisions/Trace.md",to:"Research/Plan.md",kind:"wiki"}
  ]};
}
// `?deck=handoff|done|failed`: a recorded orchestrated run for the Activity Deck. Synthetic, browser only.
const deckParam = params.get("deck");
const deckSkills = deckParam ? [{ id: "work-request", title: "Ask Olympus", agent: "olympus", olympian: null, orchestrates: true, engines: ["claude-code"], takesRequest: true, contract: { purpose: "", successCriteria: "", allowedCapabilities: [], loopBudget: 10 } }] : [];
if (deckParam) {
  const at = (second: number) => new Date(Date.now() - (deckParam === "handoff" ? 90_000 : 600_000) + second * 1000).toISOString();
  const request = "What briefing style have I asked for, and is it written in my own notes or only in learned memory? Have it checked.";
  const ev = (id: number, runId: string, agent: string, kind: string, summary: string, extra: object = {}) => ({ id, runId, engine: "claude-code", agent, kind, summary, detail: null, tool: null, path: null, subagent: false, createdAt: at(id), ...extra });
  const plan = JSON.stringify([{ agent: "research", name: "Athena", task: "Find every place Kevin's briefing style is written down, in his notes and in learned memory." }, { agent: "verification", name: "Themis", task: "Check each claimed source says what Athena reports." }]);
  const events = [
    ev(1, "fx", "olympus", "run_started", "Started Ask Olympus"), ev(2, "fx", "olympus", "tool_call", "Recalled memory", { tool: "mcp__olympus__recall_memory" }),
    ev(3, "fx", "olympus", "plan", "Planned the work: Athena, then Themis", { detail: plan }), ev(4, "fx", "olympus", "subagent_started", "Handed to Athena: Find every place the briefing style is written"),
    ev(5, "fx-h1", "research", "run_started", "Took a hand-off from Zeus"), ev(6, "fx-h1", "research", "tool_call", "Searched the vault", { tool: "mcp__olympus__search_vault" }),
    ev(7, "fx-h1", "research", "tool_call", "Read a vault note", { tool: "mcp__olympus__read_vault_note", path: "09 - System/User Profile.md" }),
  ];
  const run = (id: string, agent: string, skillId: string, extra: object = {}) => ({ id, skillId, skillVersion: 1, engine: "claude-code", agent, status: "running", parentRun: null, request: null, model: null, output: null, error: null, toolCalls: 0, startedAt: at(0), finishedAt: null, ...extra });
  const runs = [run("fx", "olympus", "work-request", { request }), run("fx-h1", "research", "research-assignment", { parentRun: "fx" })];
  if (deckParam !== "handoff") {
    events.push(ev(8, "fx-h1", "research", "result", "Finished"), ev(9, "fx", "olympus", "message", "Athena reported back"), ev(10, "fx-h2", "verification", "run_started", "Took a hand-off from Zeus"), ev(11, "fx-h2", "verification", deckParam === "failed" ? "error" : "result", deckParam === "failed" ? "Stopped: usage limit" : "Finished"), ev(12, "fx", "olympus", "result", "Finished"));
    Object.assign(runs[1], { status: "completed", finishedAt: at(8), output: { answer: "The style is written in the User Profile note and in two learned records.", unknowns: [], sources: [] } });
    runs.push(run("fx-h2", "verification", "verification-assignment", { parentRun: "fx", status: deckParam === "failed" ? "failed" : "completed", error: deckParam === "failed" ? "Claude Code stopped the run: usage limit reached." : null, finishedAt: at(11), output: deckParam === "failed" ? null : { summary: "The claim holds.", verdicts: [] } }));
    Object.assign(runs[0], { status: "completed", finishedAt: at(12), toolCalls: 12, model: "claude-test", output: { answer: "Dry and economical: state what happened, offer what is needed, stop. It is written in your User Profile note.", unknowns: [], sources: [{ tool: "read_vault_note", reference: "09 - System/User Profile.md", verified: true }], handoffs: [] } });
  }
  seedAgentEvents(events as never);
  seedSkillRuns({ runs: runs as never, skills: deckSkills as never });
}
let pickedGuide=false;
const demoPrevious=new Map<string,string>();
const demoSkills:import("../services/resourceIntake").ResourceSkill[]=[];
if(params.has("armory-demo")&&params.has("large-library")){
  for(let i=0;i<100;i++)demoSkills.push({
    id:"resource-skill-"+i,
    name:["Orbit illustrator","Motion workshop","Paused guide"][i]??"Report "+i,
    createdAt:"2026-12-14",instructions:"PRIVATE TEST INSTRUCTIONS",
    profile:{kind:i===1?"program":"guidance",enabled:i!==2,source:"demo.md",
      examples:i===0?"Make a 3D video":"Review a report",output:i===0?"scene":undefined}
  });
}
mockIPC((command,args) => {
  if(params.has("orbit-history")&&command==="memory_orbit_excerpt"){
    const root=document.documentElement;
    if(JSON.stringify(args)!==JSON.stringify({revision:"a".repeat(64)}))throw Error("Unexpected quote request");
    const count=Number(root.dataset.excerpts??0)+1;
    root.dataset.excerpts=String(count);
    if(count===1)return null;
    const quote={text:"Keep the opener to one sentence. Let the listener ask for the rest.",line:8,truncated:true};
    if(count===3)return new Promise(resolve=>window.setTimeout(()=>resolve({...quote,text:"Delayed excerpt"}),350));
    return quote;
  }
  if(params.has("orbit-history")&&command==="open_vault_note"){
    const root=document.documentElement;
    root.dataset.openedNote=String((args as {relativePath?:string}).relativePath);
    if(!root.dataset.openAttempts){
      root.dataset.openAttempts="1";
      throw Error("Synthetic note unavailable");
    }
    root.dataset.openAttempts="2";
    return null;
  }
  if(params.has("armory-demo")){
    const input=args as Record<string,unknown>;
    if(command==="pick_attachment_file"){
      if(pickedGuide)return {token:"second",fileName:"timing.md"};
      pickedGuide=true;
      return {token:"fixture",fileName:"SKILL.md"};
    }
    if(command==="extract_resource_text"&&input.token==="second")return "Hold the opening frame for a beat.";
    if(command==="extract_resource_text")return "---\nname: Scene Smith\ndescription: Plan a visual explanation in scenes.\nexamples:\n  - Turn an explanation into a 3D video\nallowed-tools: Bash\n---\nFirst write a shot list. Give each scene a camera position and an explanation in plain English.";
    if(command==="codex_subscription_authorization")return {confirmed:true};
    if(command==="resource_skill_index")return demoSkills.filter(s=>s.profile?.kind!=="program").map(s=>[s.id,s.name]);
    if(command==="resource_skills")return demoSkills;
    if(command==="add_resource_skill"){
      const value={id:"resource-skill-"+demoSkills.length,name:String(input.name),instructions:String(input.instructions),profile:input.profile as import("../services/resourceIntake").SkillProfile,createdAt:"2026-12-14"};
      demoSkills.push(value); return value;
    }
    if(command==="revise_resource_skill"){
      const expected=input.expected as import("../services/resourceIntake").ResourceSkill;
      const index=demoSkills.findIndex(s=>s.id===expected.id);
      const skill=demoSkills[index];
      demoPrevious.set(skill.id,skill.instructions);
      const next={...skill,instructions:String(input.text),revision:(skill.revision??1)+1,
        profile:skill.profile?{...skill.profile,enabled:false}:undefined};
      demoSkills[index]=next;
      return next;
    }
    if(command==="previous_resource_skill_text")return demoPrevious.get(String(input.id));
    if(command==="resource_skill")return demoSkills.find(s=>s.id===input.id);
    if(command==="set_resource_skill_profile"){
      const skill=demoSkills.find(s=>s.id===input.id)!;
      skill.profile=input.profile as typeof skill.profile;
      return;
    }
    if(command==="save_armory_export"){
      window.dispatchEvent(new CustomEvent("fixture:export",{detail:{kind:input.kind,payload:input.payload}}));
      return input.kind==="scene";
    }
    if(command==="preview_resource_skill_matches"){
      const s=demoSkills[0];
      const excluded=s.profile?.except&&String(input.task).includes(s.profile.except);
      return !excluded&&String(input.task).includes("3D")&&s.profile?.enabled?[{skillId:s.id,name:s.name,kind:"guidance",reason:"Matches your example “"+s.profile.examples+"”"}]:[];
    }
    if(command==="send_assistant_message"){
      const context=input.context as Record<string,unknown>;
      window.dispatchEvent(new CustomEvent("fixture:dispatch",{detail:context}));
      return import("../services/armoryOutputs").then(({sceneDemo})=>({
        content:"Here's why this changes the orbit.\n\n```olympus-scene\n"+JSON.stringify(sceneDemo)+"\n```",
        research:[],model:"fixture model"
      }));
    }
    if(command==="recommend_resource_skills"){
      if(!demoSkills.length)return [];
      const pick=input.requestedSkill as import("../types").RequestedSkill|undefined;
      const skill=pick?demoSkills.find(s=>s.id===pick.id&&(s.revision??1)===pick.revision):demoSkills[0];
      if(!skill)return [];
      const bytes=new TextEncoder().encode(skill.instructions);
      return crypto.subtle.digest("SHA-256",bytes).then(hash=>[{
        skillId:skill.id,name:skill.name,description:"Saved instructions · review the imported text before sharing it.",
        reason:pick?"You selected this entry in the Armory.":"Matches your example “"+skill.profile?.examples+"”",version:skill.profile?.kind==="program"?"Saved program notes":"Saved skill",output:skill.profile?.output,source:skill.profile?.source,
        contentHash:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join(""),byteCount:bytes.byteLength,
        provider:input.conversationProvider,model:input.claudeModel??input.codexModel??"fixture model",proposalId:"fixture",expiresAt:Date.now()/1000+90
      }]);
    }
    if(command==="cancel_delegation_proposal")return;
  }
  invoked.push(command);
  if (command.startsWith("plugin:event|")) return 1;
  if (command === "agent_events") return [];
  if (command === "skill_catalog") return deckSkills;
  if (command === "list_skill_runs" && params.has("workspace")) return [workspaceBrief];
  if (command === "list_skill_runs" || command === "agent_usage") return [];
  if (command === "fetch_vault_graph") return graph;
  if (command === "fetch_recent_vault_writes") return [];
  if (command === "fetch_operator_profile") return null;
  if (command === "memory_request_evidence") return structuredClone(memoryFixture);
  if (command === "model_routes") return modelPickerFixture;
  if (command === "save_model_selection") return null;
  if (command === "list_conversations") {
    const rows = structuredClone(chatFixture);
    if (params.has("workspace")) rows[0].title = "Planning the first workshop";
    return rows;
  }
  if (command === "load_conversation") return [...history, ...thisLaunch];
  if (command === "search_conversations") return [{ conversationId: "chat-memory", title: chatFixture[1].title, messageId: "m3", role: "assistant", at: chatFixture[0].updatedAt,
    snippet: "…every chat is kept, and the \u0002memory\u0003 note in Obsidian is updated after a chat goes quiet…" }];
  if (command === "rename_conversation" || command === "delete_conversation") { mutations++; return null; }
  if (command === "chat_memory_status") return { saveChats: true, learn: true, useMemory: true, savedChats: 42, earlierWaiting: 37, earlierQueued: 0, stoppedChats: 0,
    lastLearnedAt: new Date(Date.now() - 3 * 3600_000).toISOString(), lastError: null, memoryNote: "09 - System/Olympus Memory.md", chatsFolder: "10 - Conversations" };
  throw Error(`Unexpected fixture IPC: ${command}`);
});
const client: CommandCatalogClient = { read: async () => {
  reads++; if (catalogScenario === "error") throw Error("Synthetic runtime unavailable");
  const fixture = catalogFixture as unknown as { empty: CommandCatalog; history: CommandCatalog };
  const value = structuredClone(catalogScenario === "history" ? fixture.history : fixture.empty);
  if (catalogScenario === "unavailable") value.agents.filter(a => a.kind === "agent").forEach(a => { a.status = "UNAVAILABLE"; a.tone = "unavailable"; a.availability = "Synthetic missing credentials"; });
  if (catalogScenario === "six") for (let i = 0; i < 4; i++) value.agents.push({ ...structuredClone(value.agents[0]), id: `fixture-${i}`, name: `Fixture executor ${i + 1}`, description: "Synthetic executable role for layout testing only." });
  return value;
} };
const readOnlyResearch: ResearchClient = {
  catalog: async () => structuredClone(inspectionFixture.catalog) as unknown as AgentCatalog,
  list: async () => [{ id: "parent", question: "Synthetic question", status: "completed", startedAt: inspectionFixture.run.startedAt, agentIds: ["research", "verification"] }],
  inspect: async id => ({ ...structuredClone(inspectionFixture.run), id }) as unknown as ResearchRun,
  start: async () => { mutations++; throw Error("Inspection must never start"); }, cancel: async () => { mutations++; throw Error("Inspection must never cancel"); },
};

const capabilities = capabilityFixture.capabilities as unknown as CapabilitySnapshot;
const missionSets = capabilityFixture.missions as unknown as Record<"none" | "completed" | "researchActive" | "mailActive", MissionSnapshot>;
const missionFor: Record<Scenario, MissionSnapshot> = {
  "idle": missionSets.none, "agent-olympus": missionSets.none, "agent-research": missionSets.none, "agent-verification": missionSets.none,
  "agent-coding": missionSets.none, "domain-communications": missionSets.none, "capability-detail": missionSets.none, "chat-compact": missionSets.none,
  "chat-expanded": missionSets.none, "chats": missionSets.none, "preferences-memory": missionSets.none, "mission-active": missionSets.mailActive, "mission-research": missionSets.researchActive,
  "mission-complete": missionSets.completed, "mission-coding": missionSets.none, "reduced-motion": missionSets.none
};
// A synthetic delegation for the living Pantheon. `cycle` walks one run
// through every figure transition on a fixed schedule (seconds since load).
const codingStart = new Date(Date.now() - 134_000).toISOString();
function codingMission(phase: "editing" | "approval" | "verifying"): Mission {
  const step = (id: string, label: string, agent: string | null, state: MissionStep["state"]): MissionStep => ({ id, label, agent, state, recorded: state === "completed" ? "completed" : state === "active" ? "running" : null, tools: agent === "coding-delegate" ? ["claude-code", "git"] : [], skills: [] });
  return { id: "delegation-fixture", kind: "coding-delegation", workflow: "Project delegation", title: "Project delegation", request: "Build the interface components", status: phase === "approval" ? "waiting" : "running", startedAt: codingStart, finishedAt: null,
    approval: phase === "approval" ? { required: true, detail: "Synthetic implementation approval" } : null, result: null, destination: "project", source: "fixture",
    steps: [step("planning", "Plan the change", "coding-delegate", "completed"), step("editing", "Building interface components", "coding-delegate", phase === "verifying" ? "completed" : "active"), step("review", "Verify the result", "verification", phase === "verifying" ? "active" : "pending")] };
}
const CODING_CYCLE: readonly [number, "editing" | "approval" | "verifying" | null][] = [[0, null], [5, "editing"], [17, "approval"], [24, "editing"], [30, "verifying"], [36, null]];
const workspaceBrief = {
  id:"skill-reference", skillId:"opening-brief", status:"completed",
  startedAt:"2026-09-28T09:00:00Z", finishedAt:"2026-09-28T09:01:00Z",
  output:{brief:"I'd try the smaller workshop first. You wanted a chance to see people use the prototype, and the library just offered you a room for Thursday. A handful of people around one table would tell you more than a full room watching a demo.",
    items:[{headline:"A smaller workshop",why:"The library offered a room for six. Your notes say the next question is where first-time users get stuck.",recommendation:"Give each person the prototype before you explain it.",sources:[{tool:"read_vault_note",reference:"Workshop goals"},{tool:"read_mail_thread",reference:"Library room offer"}]}],
    coverage:"Workshop notes and the room offer. Availability is unconfirmed."}
};
const chatFixture: ConversationSummary[] = [
  { id: "chat-launch", title: "Which of my research notes support evidence-first review?", summary: "", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), messageCount: 4, legacy: false, vaultPath: null },
  { id: "chat-memory", title: "How Olympus should remember", summary: "Agreed that every chat is kept, saved to Obsidian and learned from automatically; temporary chats are not.", createdAt: new Date(Date.now() - 26 * 3600_000).toISOString(), updatedAt: new Date(Date.now() - 25 * 3600_000).toISOString(), messageCount: 14, legacy: false, vaultPath: "10 - Conversations/2026/10/How Olympus should remember.md" },
  { id: "legacy-41", title: "Pokedex sprite pipeline", summary: "", createdAt: "2026-09-21T15:02:00Z", updatedAt: "2026-09-21T16:40:00Z", messageCount: 31, legacy: true, vaultPath: null }
];
// The fixture's clock: completed runs are "recent" only relative to this instant.
const fixtureNow = Date.parse("2026-09-29T07:20:00Z");
const earlier = new Date(Date.now() - 26 * 3600_000).toISOString();
const history: ConversationMessage[] = Array.from({ length: 14 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? "assistant" : "user", timestamp: "12:04", at: earlier,
  content: i % 2 ? "This is synthetic conversation evidence for the Command layout. The real catalog is read-only. ".repeat(3) : "Show the available operational roles." }));
const thisLaunch: ConversationMessage[] = [
  { id: "s1", role: "user", timestamp: "09:02", at: new Date().toISOString(), content: "Which of my research notes support evidence-first review?" },
  { id: "s2", role: "assistant", timestamp: "09:02", at: new Date().toISOString(), content: "Two library entries support it directly: **Evidence Before Authority** and **Checklist Discipline**. A third discusses review cost without taking a side.\n\nIf you want the claims checked against the excerpts, run a research verification from the Research view; it records each claim as supported, contradicted or insufficient." },
  { id: "s3", role: "user", timestamp: "09:04", at: new Date().toISOString(), content: "What's still unresolved?" },
  { id: "s4", role: "assistant", timestamp: "09:04", at: new Date().toISOString(), content: "Whether the review step slows delivery. The library has one article arguing it does, from a different domain. That is the claim a verification run would mark insufficient." }
];

function ArmoryDemo(){
  const preview=useCommandArmory(false,null);
  return <Harness capabilities={preview.capabilities!}/>;
}

function Harness({capabilities}:{capabilities:CapabilitySnapshot}) {
  const flagship = params.has("flagship");
  const [key, setKey] = useState(0), [destination, setDestination] = useState<null | { runId?: string; projects?: boolean }>(null);
  const [layout, setLayout] = useState<"compact" | "expanded">(scenario === "chat-compact" ? "compact" : "expanded");
  const [preferencesOpen,setPreferencesOpen]=useState(false);
  const [catalogReady, setCatalogReady] = useState(false);
  const missions = params.get("missions") === "2" ? {observedAt:missionSets.researchActive.observedAt, missions:[...missionSets.researchActive.missions.filter(m=>m.status==="running"), ...missionSets.mailActive.missions.filter(m=>m.status==="running").map(m=>({...m,status:"waiting" as const,approval:{required:true,detail:"Synthetic approval checkpoint"}}))]} : missionFor[scenario];
  const [codingPhase, setCodingPhase] = useState<"editing" | "approval" | "verifying" | null>(scenario === "mission-coding" && !params.has("cycle") ? "editing" : null);
  useEffect(() => {
    if (scenario !== "mission-coding" || !params.has("cycle")) return;
    const timers = CODING_CYCLE.map(([at, phase]) => window.setTimeout(() => setCodingPhase(phase), at * 1000));
    return () => timers.forEach(clearTimeout);
  }, []);
  const missionSnapshot = useMemo(() => scenario === "mission-coding" ? { observedAt: new Date().toISOString(), missions: codingPhase ? [codingMission(codingPhase)] : [] } : missions, [codingPhase]);
  const command = useCommandView(capabilities, missionSnapshot, fixtureNow);
  const [extraMessages,setExtraMessages]=useState<ConversationMessage[]>([]);
  const [briefFixturePending,setBriefFixturePending]=useState(params.get("brief-update")==="pending");
  const [mailWarning] = useState(params.get("brief-update")==="mail" ?
    {text:"Reconnect Gmail to include newer mail. Last sync Dec 6, 12:20 PM.",settings:true} : null);
  const previousBriefFixture:ConversationMessage|null=params.get("brief-update")==="saved"?
    {id:"conversation-briefing-skill-reference",role:"assistant",timestamp:"Earlier",at:workspaceBrief.finishedAt,content:workspaceBrief.output.brief}:params.has("brief-update") && !mailWarning?{id:"previous-fixture",role:"assistant",timestamp:"Yesterday",at:"2026-11-07T17:00:00Z",content:"Your workshop delivery was due Tuesday. This is the last completed brief, not a new update."}:null;
  useEffect(()=>{
    if(!params.has("conversation-test")&&!params.has("armory-demo"))return;
    const receive=(event:Event)=>setExtraMessages(items=>[...items,{id:`incoming-${items.length}`,role:"assistant",at:new Date().toISOString(),timestamp:"Now",content:params.has("armory-demo")&&event instanceof CustomEvent&&typeof event.detail==="string"?event.detail:"Synthetic new response for scroll verification."}]);
    window.addEventListener("fixture:conversation-reply",receive);
    return()=>window.removeEventListener("fixture:conversation-reply",receive);
  },[]);
  const messages = [...(scenario === "chat-expanded" || scenario === "chats" ? [...history, ...thisLaunch] : history),...extraMessages];
  if(params.has("memory-evidence"))messages.push({id:"memory-response",role:"assistant",timestamp:"Now",content:"The conversation layout separates discussion from mission oversight. See response details for the prepared memory evidence.",request:{id:"fixture-memory-request",provider:"fixture",requestedModel:"requested-fixture",actualModel:"actual-fixture",capability:"PRIMARY",purpose:"command",reasoningEffort:"medium",requestedAt:new Date().toISOString(),latencyMs:30,firstTokenMs:10,status:"completed",fallbackFrom:null,escalationReason:null,usage:null,errorCode:null}});

  if(params.has("briefing-coverage"))messages.push({id:"conversation-briefing-coverage-fixture",role:"assistant",timestamp:"Now",content:"Your electric bill is set to autopay on November 24, so you don't need to send a separate payment.",briefing:{kind:"model_synthesis",preparedAt:Date.now(),sources:[{id:"mail:fixture",revision:"a".repeat(64)}],packetRevision:"b".repeat(64),provider:"fixture",model:"fixture",requestId:"fixture-brief",coverage:{mail:true,projects:true}}});

  const suggestions = useMemo(() => suggestionsFor(capabilities), []);
  const [chatSession, setChatSession] = useState<ChatSession>({ id: "chat-launch", title: params.has("workspace") ? "Planning the first workshop" : "", temporary: params.has("temporary-demo") });
  if (params.has("workspace") && chatSession.id === "chat-launch") {
    messages.splice(0, messages.length, {id:"workshop-question",role:"user",timestamp:"Yesterday",content:"Before we invite everyone, what would help us learn the most from a first workshop?"});
    if (params.get("brief-update")!=="saved") messages.push({id:"conversation-briefing-skill-reference",role:"assistant",kind:"briefing",content:workspaceBrief.output.brief,timestamp:"08:30"});
    if(params.has("armory-demo"))messages.push(...extraMessages);
  }
  const chats: ChatControls = {
    session: chatSession,
    onNew: temporary => { setChatSession({ id: `fixture-${Date.now()}`, title: "", temporary: Boolean(temporary) }); return null; },
    onOpen: async (id, title) => { setChatSession({ id, title, temporary: false }); return null; },
    onRename: async () => { mutations++; }, onDelete: async () => { mutations++; }
  };
  useEffect(() => {
    if (scenario === "agent-research") command.selectAgent("research");
    if (scenario === "agent-verification") command.selectAgent("verification");
    if (scenario === "agent-coding") { command.selectAgent("coding-delegate"); command.setSelectedCapability("claude-code"); }
    if (scenario === "domain-communications") command.setSelectedDomain("communications");
    if (scenario === "capability-detail") { command.setSelectedDomain("research"); command.setSelectedCapability("claim-verification"); }
  }, []);
  useEffect(() => {
    const observer = new MutationObserver(() => { if (document.querySelector(".agent-role-row, .olympus-armory")) { setCatalogReady(true); observer.disconnect(); } });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  useEffect(() => { if (catalogReady) void markVisualReady(); }, [catalogReady]);

  return <><BackgroundLayer /><main className="app-shell mode-command" data-chat-layout={layout}><div className="panel-slot panel-slot-header"><HeaderBar mode="command" onSelectMode={() => {}} projects={projects} /></div>
    <div className="dashboard-body"><section className="main-grid">
      <aside className="tools-rail dashboard-column panel-shell surface-chrome" aria-label="Global icon rail">{[Layers, MessageSquare, BookOpen, Network].map((Icon, i) => <span key={i} style={{ padding: "12px 8px", color: "#a9b7c5" }}><Icon size={17} /></span>)}</aside>
      {flagship ? <OlympusArmory capabilities={capabilities} missions={missionSnapshot} preview selectedAgent={command.agent} onSelectAgent={command.selectAgent} onDestination={destination=>setDestination(destination==="project"?{projects:true}:{})}
        workspace={params.has("workspace") ? <CommandWorkspace chats={chats} disabled={false} projects={projects}
          onProject={()=>setDestination({projects:true})} onAllProjects={()=>setDestination({projects:true})}
          onConversation={()=>window.dispatchEvent(new Event("olympus:focus-console"))} /> : undefined}/> : <CommandAgentCatalog key={key} client={client} available selectedId={command.agent} onSelect={command.selectAgent}
        onResearch={runId => setDestination({ runId })} onProjects={() => setDestination({ projects: true })}
        capabilities={capabilities} working={command.focus.agents} orchestrating={command.focus.running} selectedCapability={command.selectedCapability} onSelectCapability={command.setSelectedCapability} />}
      <section className="center-stack dashboard-column"><div className="panel-slot panel-slot-instrument">
        <CommandInstrument missions={command.liveMissions} selectedMission={command.selectedMissionId} onSelectMission={command.selectMission} visualState={voiceParam==="speaking"||voiceParam==="listening"||voiceParam==="thinking"?voiceParam:undefined} voiceLevel={Number(params.get("level")??0)} voiceSnapshot={voiceFixture} spokenReplies={voiceParam!=="off"} voiceReady onSpokenRepliesToggle={() => {}} flagship={flagship} onProjects={()=>setDestination({projects:true})} projects={projects} capabilities={capabilities} view={command.view} light={command.light} activeDomains={command.activeDomains}
          missionOperation={command.missionOperation} working={command.working} selectedDomain={command.selectedDomain} selectedCapability={command.selectedCapability}
          onHoverDomain={command.setHoverDomain} onSelectDomain={command.setSelectedDomain} onSelectCapability={command.setSelectedCapability} />
      </div>{params.has("usage-fixture")&&<span className="usage-fixture-label">SYNTHETIC USAGE PREVIEW</span>}{flagship && <UsageSummary layout="dock" managementApi={usageManagementFixture} previewLabel={params.has("usage-fixture")?"Synthetic usage fixture / no provider calls":undefined} snapshots={params.has("usage-fixture")?usageFixture(params.get("usage-fixture")==="fresh",params.get("usage-fixture")==="historical"):undefined}/>}</section>
      <section className="right-stack dashboard-column"><div className="panel-slot panel-slot-chat">
        <ChatPanel companion={flagship} inspectionProjects={["fixture-repo"]} messages={messages} autoSpeak={false} onAutoSpeakChange={() => {}}
          briefMailWarning={mailWarning} onOpenPreferences={() => { document.documentElement.dataset.preferencesRequested="true"; }} onSendMessage={(text,_,requestedSkill) => {
            mutations++;
            if(params.has("armory-demo")&&requestedSkill)void import("../services/assistant").then(({requestAssistantReply})=>
              requestAssistantReply([{role:"user",id:"manual",timestamp:"Now",content:text}],{} as import("../types").OlympusSettings,[],undefined,
                {requestedSkill,engineChoice:{provider:"codex",codexModel:"gpt-6.3-astra",claudeModel:"claude-sonnet-5-5"}})
            ).catch(e=>{if(!String(e).includes("cancelled"))throw e;});
          }}
          onNewBriefing={params.has("workspace") ? async()=>{} : undefined}
          previousBriefing={previousBriefFixture} briefingPending={briefFixturePending} briefingNoUpdate={params.get("brief-update")==="empty"} briefingCompared={params.get("brief-update")==="shadow"} onCancelBriefing={async()=>{document.documentElement.dataset.briefCancelled="true";setBriefFixturePending(false)}}
          activeMissions={command.liveMissions} selectedMissionId={command.selectedMissionId} onSelectMission={command.selectMission} layout={layout} onLayoutChange={setLayout} mission={command.mission} capabilities={capabilities} suggestions={flagship?suggestions.slice(0,3):suggestions}
          onOpenMission={destination => setDestination(destination === "research" ? {} : { projects: true })} onDismissMission={command.dismissMission} chats={flagship ? chats : undefined} />
      </div></section>
    </section></div>
    {!params.has("scenario") && <div className="command-fixture-controls"><span>SYNTHETIC · no live observations</span><label>Fixture <select aria-label="Agent catalog fixture" defaultValue="empty" onChange={e => { catalogScenario = e.target.value; setKey(n => n + 1); }}>{["empty", "history", "unavailable", "six", "error"].map(s => <option key={s}>{s}</option>)}</select></label>
      <button onClick={() => { reduced = !reduced; listeners.forEach(f => f()); }}>Toggle reduced motion</button>
      <label>Scenario <select aria-label="Visual scenario" value={scenario} onChange={e => { location.search = `?scenario=${e.target.value}`; }}>{Object.keys(SCENARIOS).map(s => <option key={s}>{s}</option>)}</select></label>
      <details><summary>Test results</summary><pre id="result">Manual visual study</pre></details></div>}
    {scenario === "preferences-memory" && <div className="modal-backdrop"><div className="modal-dialog preferences-dialog" role="dialog" aria-label="Olympus Preferences" style={{ position: "fixed", top: 90, left: "50%", transform: "translateX(-50%)", maxHeight: "calc(100vh - 120px)", overflow: "auto", zIndex: 50 }}>
      <section className="preferences-section" aria-labelledby="preferences-memory"><MemorySettings /></section></div></div>}
    {destination && <section className="command-fixture-inspector" aria-label="Existing inspection destination">{destination.projects ? <><button onClick={() => setDestination(null)}>Return to Command catalog</button><p>Project destination · fixture only</p></> :
      <ResearchVerification client={readOnlyResearch} available requestedRunId={destination.runId} inspectionOnly onReturn={() => setDestination(null)} />}</section>}
  </main>{params.has("management-harness")&&<AmbientDock preferencesOpen={preferencesOpen} onPreferencesOpen={setPreferencesOpen} voicePreferences={DEFAULT_VOICE_PREFERENCES} onVoicePreferences={()=>{throw Error("No preference writes in management fixture")}} settingsReady mode="command" onRefresh={()=>{document.documentElement.dataset.fixtureRefresh="called"}} onCycleMode={()=>{document.documentElement.dataset.fixtureCycle="called"}}/>}<style>{`.command-fixture-controls{position:fixed;left:18px;bottom:3px;right:18px;display:flex;align-items:center;gap:14px;font:9px monospace;z-index:30;color:#acbacb}.command-fixture-controls button,.command-fixture-controls select{font:9px monospace;background:#10202d;color:#bdcbd8;border:1px solid #64798c55;padding:2px 5px}.command-fixture-controls details{margin-left:auto}.command-fixture-controls pre{position:absolute;bottom:20px;right:0;max-height:55vh;max-width:80vw;overflow:auto;white-space:pre-wrap;background:#07121e;padding:14px;border:1px solid #526479}.command-fixture-inspector{position:fixed;inset:90px 20px 35px;overflow:auto;z-index:40;background:#0a1522;border:1px solid #64798c;padding:15px}`}</style></>;
}

// `?voice=speaking|listening|thinking|off|error&level=n` drives the voice dock.
// SYNTHETIC: with a level above 0 a generated, speech-shaped spectrum stands in
// for real audio, through the same SignalSource interface the voice service
// uses; `&audio=none` leaves the state without any analysable audio.
const voiceParam = params.get("voice");
const fixtureLevel = Number(params.get("level") ?? 0);
const voiceFixture = ({
  speaking: { phase: "SPEAKING", level: fixtureLevel, muted: params.has("muted"), active: true, microphoneOn: false },
  listening: { phase: "LISTENING", level: fixtureLevel, muted: false, active: true, microphoneOn: true, microphoneCapturing: true },
  thinking: { phase: "PROCESSING", level: 0, muted: false, active: true, microphoneOn: false },
  error: { phase: "ERROR", level: 0, muted: false, active: false, microphoneOn: false, error: "Fixture failure" },
} as Record<string, Partial<VoiceSnapshot>>)[voiceParam ?? ""] as VoiceSnapshot | undefined;
function syntheticVoice(level: number): SignalSource {
  const started = performance.now();
  return {
    read(spectrum) {
      const t = (performance.now() - started) / 1000;
      // Irregular syllables at speech rate, with drifting formants.
      const syllable = Math.max(0, 0.55 * Math.sin(t * 9.1) + 0.3 * Math.sin(t * 5.3 + 1) + 0.25 * Math.sin(t * 13.7 + 2));
      const envelope = level * Math.min(1, 0.2 + syllable);
      const formants = [520 + 120 * Math.sin(t * 2.1), 1480 + 300 * Math.sin(t * 1.3 + 1), 2600 + 200 * Math.sin(t * 0.9)];
      for (let k = 0; k < spectrum.length; k++) {
        const hz = (k * 24000) / spectrum.length;
        const shape = formants.reduce((sum, f, i) => sum + Math.exp(-(((hz - f) / (140 + i * 90)) ** 2)) / (i + 1), 0);
        spectrum[k] = -105 + envelope * (38 + 42 * shape) - hz / 600;
      }
      return { rmsDb: -54 + 44 * envelope, sampleRate: 48000 };
    },
    dispose() {},
  };
}
if (fixtureLevel > 0 && params.get("audio") !== "none" && (voiceParam === "speaking" || voiceParam === "listening")) {
  voiceSignal.attach(voiceParam === "speaking" ? "output" : "input", syntheticVoice(fixtureLevel));
}

const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
/** Sets `data-visual-ready` once the scenario is genuinely painted; never on a timer alone. */
async function markVisualReady() {
  await document.fonts.ready;
  const deadline = performance.now() + 20_000;
  // The instrument is painted when the WebGL scene reports ready, or when the flat fallback is in place.
  while (performance.now() < deadline) {
    const instrument = document.querySelector<HTMLElement>(".command-instrument");
    if (instrument && (instrument.dataset.sceneReady === "true" || document.querySelector(".hybrid-status"))) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  // Finite transitions and entrance animations settle; ambient infinite ones are expected.
  while (performance.now() < deadline && document.getAnimations().some(animation => animation.playState === "running" && animation.effect?.getComputedTiming().iterations !== Infinity)) await frame();
  await frame(); await frame();
  document.documentElement.dataset.visualRenderer = document.querySelector<HTMLElement>(".command-instrument")?.dataset.renderer ?? "none";
  document.documentElement.dataset.visualReady = scenario;
}

createRoot(document.getElementById("root")!).render(params.has("armory-demo")?<ArmoryDemo/>:<Harness capabilities={capabilities}/>);
const wait = (ms = 180) => new Promise(r => setTimeout(r, ms));
async function checks() {
  const results: string[] = []; const check = (condition: unknown, label: string) => { if (!condition) throw Error(label); results.push(label); };
  const query = <T extends Element = HTMLElement>(selector: string) => document.querySelector(selector) as T;
  const click = (text: string, root: ParentNode = document) => { const button = [...root.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent?.includes(text)); if (!button) throw Error("Missing " + text); button.click(); };
  const fixture = async (value: string) => { const input = query<HTMLSelectElement>('[aria-label="Agent catalog fixture"]'); input.value = value; input.dispatchEvent(new Event("change", { bubbles: true })); await wait(); };
  const detail = () => query(".agent-selected-detail")?.textContent ?? "";
  const rect = (selector: string) => query(selector).getBoundingClientRect();
  const layoutChecks = () => {
    const catalog = rect(".command-agent-catalog"), dial = rect(".command-instrument__dial"), right = rect(".right-stack"), chat = rect(".command-console"), rail = rect(".tools-rail");
    check(rail.right <= catalog.left && catalog.right <= dial.left + 2 && dial.right <= right.left + 2, "Rail → catalog → instrument → chat do not overlap");
    check(chat.left >= right.left - 1 && chat.right <= right.right + 1 && chat.top >= right.top - 1 && chat.bottom <= right.bottom + 1, "Chat stays within its reserved column");
    const center = rect(".center-stack"); check(Math.abs((dial.left + dial.right) / 2 - (center.left + center.right) / 2) < 8, "Instrument remains centered in the middle zone");
  };
  const ringNames = () => [...document.querySelectorAll(".capability-ring__name")].map(node => node.textContent ?? "");
  try {
    await wait(800); for (let i = 0; i < 80 && !document.querySelector('[data-scene-ready="true"]'); i++) await wait(100);
    check(document.querySelector('[data-scene-ready="true"]'), "Existing hybrid instrument initializes");
    check(runCapabilitiesHarness().passed, "Capability projection derivations pass");
    check(query(".command-agent-catalog").textContent?.includes("1 orchestrator · 3 agents"), "Count excludes the separate orchestrator");
    check(document.querySelectorAll(".agent-role-row").length === 4, "Only Olympus and three real role fixtures appear");
    check(!query(".command-agent-catalog").textContent?.match(/Research Analyst|Project Architect|Daily Briefing|Obsidian Curator|Strategy General|Project Soldier/), "No documentary candidates enter the operational HUD");
    check(detail().includes("Main orchestrator") && !detail().includes("Full system"), "Olympus has bounded real orchestration authority");
    check(Boolean(query(".console-inspect-project")), "Read-only project inspection is discoverable in the console");
    // The ring is capability, not projects.
    check(document.querySelectorAll(".capability-ring__hit").length === capabilities.domains.length, "One ring sector per capability domain");
    check(!ringNames().some(name => projects.some(project => name.toUpperCase().includes(project.name.toUpperCase()))), "No project names on the Command ring");
    check(!document.querySelector(".capability-node"), "Idle aggregate armory reveals no individual capabilities");
    check(detail().includes(`${capabilities.tools.length} · the full armory`), "Olympus Core shows the aggregate armory count from the projection");
    layoutChecks(); const baseline = rect(".command-instrument__dial");
    click("Research Agent"); await wait();
    check(detail().includes("Research Retrieval") && detail().includes("Evidence Synthesis") && detail().includes("No recorded executions yet"), "Research shows real skills, scope, version and empty history");
    const lens = [...document.querySelectorAll<HTMLElement>(".capability-node")].map(node => node.dataset.capability).sort();
    check(JSON.stringify(lens) === JSON.stringify(["evidence-synthesis", "model-primary", "pantheon", "research-retrieval"]), "Research lens reveals exactly its contract's Tools and Skills");
    click("Verification Agent"); await wait();
    check(detail().includes("Claim Verification") && detail().includes("Research Agent"), "Verification has its separate skill and declared peer");
    check([...document.querySelectorAll<HTMLElement>(".capability-node")].map(n => n.dataset.capability).sort().join() === "claim-verification,model-primary,pantheon", "Verification lens matches its contract");
    click("Coding Delegate"); await wait();
    check(detail().includes("Legacy / unversioned") && detail().includes("UNPROVEN") && detail().includes("No completed Olympus delegation runs"), "Coding stays unversioned and unproven");
    check(query('.capability-node[data-capability="claude-code"]')?.getAttribute("data-state") === "unavailable", "An unavailable executor is drawn unavailable, not ready");
    click("Olympus Core"); await wait();
    check(!document.querySelector(".capability-node"), "Olympus Core restores the aggregate view");
    query<SVGElement>('.capability-ring__hit[data-domain="communications"]').dispatchEvent(new MouseEvent("click", { bubbles: true })); await wait();
    check(document.querySelectorAll(".capability-node").length === 5, "Selecting a domain reveals its Tools and Skills");
    query<SVGElement>('.capability-node[data-capability="communication-assess"] .capability-node__hit').dispatchEvent(new MouseEvent("click", { bubbles: true })); await wait();
    check(query(".capability-detail")?.textContent?.includes("Communication Assessment") && query(".capability-detail")?.textContent?.includes("Inspection only"), "Capability detail opens in the catalog, not over the core");
    click("Olympus Core", query(".capability-detail")); await wait();
    await fixture("unavailable"); click("Research Agent"); await wait();
    check(detail().includes("UNAVAILABLE") && detail().includes("Synthetic missing credentials"), "Missing dependencies cannot display ready");
    await fixture("history"); click("Research Agent"); await wait();
    check(detail().includes("2 executions") && document.querySelectorAll(".agent-recent-runs button").length === 2, "Persisted child execution count and saved history are displayed");
    query<HTMLButtonElement>(".agent-recent-runs button").click(); await wait();
    check(query<HTMLSelectElement>('.command-fixture-inspector [aria-label="Saved research runs"]').value === "parent" && query(".command-fixture-inspector").textContent?.includes("Research Verification · inspection"), "Recent execution opens its parent run in existing inspector");
    check(!document.querySelector(".command-fixture-inspector form") && !query(".command-fixture-inspector").textContent?.includes("Cancel this run"), "Deep-linked inspection exposes no execution controls"); click("Return to Command catalog"); await wait();
    await fixture("six"); check(document.querySelectorAll(".agent-role-row").length === 8 && query(".agent-catalog-list").scrollHeight > query(".agent-catalog-list").clientHeight, "Future executable fixtures scroll vertically without fixed slots");
    await fixture("error"); check(!document.querySelector(".agent-status") && query(".command-agent-catalog").textContent?.includes("Agent catalog could not be read from the local database") && Boolean(query(".agent-catalog-error button")), "Read failure removes stale ready claims");
    await fixture("empty"); click("Olympus Core"); await wait();
    query<HTMLButtonElement>('.agent-detail-tabs [role="tab"]:nth-child(3)').click(); await wait();
    check(query('.agent-tab-content').textContent?.includes("Gmail"), "Tools tab exposes actual tool bindings");
    query<HTMLButtonElement>('.agent-detail-tabs [role="tab"]:nth-child(4)').click(); await wait();
    check(query('.agent-tab-content').textContent?.includes("Authority"), "Policies tab retains backend authority");
    query<HTMLButtonElement>('.agent-detail-tabs [role="tab"]:nth-child(1)').click(); await wait();
    query<SVGElement>('[aria-label="Open Project workspace"]').dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));await wait();
    check(query('.command-fixture-inspector').textContent?.includes("Project destination"), "Project orbital shortcut navigates without executing");
    click("Return to Command catalog");await wait();
    // Chat: expanded workspace by default in Command, compact on request.
    check(query(".command-console").dataset.layout === "expanded" && query(".console-idle"), "Command opens with the expanded chat workspace in its ready state");
    layoutChecks();
    const suggestion = query<HTMLButtonElement>(".console-suggestion"); suggestion?.click(); await wait();
    check(query<HTMLTextAreaElement>('[aria-label="Command to Olympus"]').value.length > 0 && mutations === 0, "A suggestion fills the composer and sends nothing");
    query<HTMLButtonElement>('[aria-label="Compact console"]').click(); await wait(400);
    check(query(".command-console").dataset.layout === "compact" && query(".command-console").dataset.mode === "dormant", "Compact console returns to the anchored command bar");
    // A scripted click does not take focus the way a pointer does; release the composer the suggestion focused.
    query<HTMLTextAreaElement>('[aria-label="Command to Olympus"]').blur();
    query<HTMLTextAreaElement>('[aria-label="Command to Olympus"]').focus(); await wait(500); check(query(".command-console").dataset.mode === "engaged", "Compact console opens upward"); layoutChecks();
    check(!document.querySelector('[aria-label="Open conversation history"],[aria-label="Record an observation"]'), "Chat omits redundant header actions"); query<HTMLButtonElement>('.console-history-controls button').click(); await wait(500); check(query(".command-console").dataset.mode === "transcript", "Full history expansion uses the right reserve"); layoutChecks();
    check(Math.abs(rect(".command-instrument__dial").width - baseline.width) < 1, "Chat expansion does not resize instrument geometry");
    query<HTMLTextAreaElement>('[aria-label="Command to Olympus"]').dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await wait();
    query<HTMLTextAreaElement>('[aria-label="Command to Olympus"]').dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await wait();
    check(query(".command-console").dataset.mode === "dormant", "Collapsed console returns to bottom-right compact state");
    query<HTMLButtonElement>('[aria-label="Expand conversation"]').click(); await wait(400);
    check(query(".command-console").dataset.layout === "expanded", "Expanding restores the workspace without losing state");
    click("Toggle reduced motion"); await wait(900); const canvas = query<HTMLCanvasElement>(".hybrid-core canvas"), frames = canvas.dataset.frames; await wait(700); check(canvas.dataset.frames === frames, "Reduced motion freezes the existing GPU instrument");
    check([...document.querySelectorAll(".command-agent-catalog *")].every(el => getComputedStyle(el).animationName === "none"), "Catalog introduces no ambient animation");
    check(runProjectRingHarness().passed, "Project-ring layout checks still pass (the note field's placement)");
    check(runGlyphStateHarness().passed, "Existing glyph-state checks pass");
    check(runAmbientMotionHarness().passed, "Existing ambient-motion checks pass");
    const allowed = new Set(["acceptance_profile", "fetch_vault_graph", "fetch_recent_vault_writes", "fetch_operator_profile", "model_routes", "agent_events", "skill_catalog", "list_skill_runs", "agent_usage", "plugin:event|listen", "plugin:event|unlisten"]);
    check(invoked.every(command => allowed.has(command)), `Inspection invoked no capability (${[...new Set(invoked)].join(", ")})`);
    check(mutations === 0 && reads > 0, "Catalog selection, refresh, lenses and cross-links perform reads only");
    check(document.documentElement.scrollWidth <= innerWidth + 2, "Desktop composition has no horizontal overflow");
    query("#result").textContent = results.map(r => "PASS " + r).join("\n") + `\n${results.length} Command/catalog checks passed`;
  } catch (e) { query("#result").textContent = results.map(r => "PASS " + r).join("\n") + "\nFAIL " + String(e); }
}
if (params.has("check")) void checks();

async function inspectionChecks(){
 await wait(800);
 try{
  const menu=document.querySelector<HTMLDetailsElement>(".console-inspect-project")!;menu.open=true;
  const select=document.querySelector<HTMLSelectElement>('[aria-label="Inspect a project read-only"]')!;
  select.value="fixture-repo";select.dispatchEvent(new Event("change",{bubbles:true}));await wait();
  if(!document.querySelector<HTMLTextAreaElement>("#olympus-console-input")!.value.startsWith("/inspect fixture-repo:"))throw Error("Missing scoped draft");
  if(mutations!==0)throw Error("Selection executed an action");
  if(document.querySelector('[placeholder="Something Olympus should know about how you work."]'))throw Error("Opened observation writer");
  document.getElementById("result")!.textContent="PASS scoped draft; no send; no memory writer";
 }catch(error){document.getElementById("result")!.textContent="FAIL "+String(error);}
}
if(params.has("inspect-check"))void inspectionChecks();
