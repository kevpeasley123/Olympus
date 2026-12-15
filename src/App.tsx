import { useProjectReviewScheduler } from "./services/skillSchedule";
import {UsageSummary} from "./components/panels/UsageSummary";
import "./components/panels/projectDock.css";
import { Communications } from "./components/panels/Communications";
import { realtimeVoice, voicePreview, useVoiceState, type VoiceSnapshot } from "./services/realtimeVoice";
import type { OlympusVisualState } from "./services/ambientMotion";
import { validateVoiceNavigation } from "./services/voiceContract";
import { operationalStatuses, type OperationalStatus } from "./services/projectCommandBoard";
import { MotionConfig } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackgroundLayer } from "./components/BackgroundLayer";
import { AmbientDock } from "./components/panels/AmbientDock";
import { ChatPanel } from "./components/panels/ChatPanel";
import { CommandInstrument } from "./components/panels/CommandInstrument";
import { OlympusArmory } from "./components/panels/OlympusArmory";
import { CommandWorkspace } from "./components/panels/CommandWorkspace";
import type { ResearchInspectionTarget } from "./services/commandAgents";
import { HeaderBar } from "./components/panels/HeaderBar";
import { LibraryPanel } from "./components/panels/LibraryPanel";
import { ProjectsPanel } from "./components/panels/ProjectsPanel";
import { QuickbarPanel } from "./components/panels/QuickbarPanel";
import { ToolBelt } from "./components/panels/ToolBelt";
import { WriteConfirmDialog } from "./components/panels/WriteConfirmDialog";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { projectHasOpenWork, readViewSlice, useViewSlice } from "./state/viewState";
import { subscribeToNavigation } from "./services/navigation";
import { isTauriRuntime, openVaultNote } from "./services/launcher";
import { useActionQueue } from "./hooks/useActionQueue";
import { usePantheon } from "./hooks/usePantheon";
import { useDashboardData } from "./hooks/useDashboardData";
import { useDashboardMode } from "./hooks/useDashboardMode";
import type { DashboardMode } from "./hooks/useDashboardMode";
import { useCommandArmory } from "./hooks/useCommandArmory";
import { useCommandView } from "./hooks/useCommandView";
import { suggestionsFor, type Mission } from "./services/capabilities";

const CHAT_LAYOUT_KEY = "olympus.commandChatLayout";
/** A per-viewer convenience; storage can be unavailable, and then it is simply not remembered. */
function readChatLayout(): "compact" | "expanded" {
  try { return window.localStorage.getItem(CHAT_LAYOUT_KEY) === "compact" ? "compact" : "expanded"; } catch { return "expanded"; }
}

function App() {
  useProjectReviewScheduler();
  const [preferencesOpen,setPreferencesOpen]=useState(false);
  const [projectChatOpen,setProjectChatOpen]=useState(false);
  const [projectReplyReady,setProjectReplyReady]=useState(false);
  const projectDockRef=useRef<HTMLButtonElement>(null);
  const [chatLayout,setChatLayoutState]=useState<"compact"|"expanded">(readChatLayout);
  const setChatLayout=useCallback((layout:"compact"|"expanded")=>{setChatLayoutState(layout);try{window.localStorage.setItem(CHAT_LAYOUT_KEY,layout)}catch{/* not remembered */}},[]);
  const [researchInspection,setResearchInspection]=useState<ResearchInspectionTarget|null>(null);
  const {
    settings, settingsReady, updateVoicePreferences, retryStartup,
    tools,
    quickApps,
    projects,
    sessionBoundary,
    openingBriefing, requestBriefing, briefingPending, previousBriefing, briefingNoUpdate, briefingCompared, briefingNotice, briefMailWarning, cancelBriefing,
    briefCanSwitch, otherBriefPending, returnToBrief, dismissBackgroundBrief, useAvailableMail,
    projectNoteWarnings,
    chat,
    chatSession, newChat, openChat, renameChat, deleteChat, syncChatTitle,
    chatPending, chatProgress, cancelChat, replyTarget, dismissReply, unsavedReplies,
    chatError,
    chatModel,
    chatProducing,
    chatFellBackFrom,
    chatCapability,
    sendChatMessage,
    updateVoiceMessage,
    refreshAll,
    projectScan,
    rescanProjects,
    demoData
  } = useDashboardData();
  const voice = useVoiceState();
  function toggleSpokenReplies(){
    if(!settingsReady)return;
    voicePreview.stop();
    const next=realtimeVoice.setSpokenReplies(!settings.autoSpeak);
    updateVoicePreferences({autoSpeak:next.autoSpeak,speechProvider:next.speechProvider});
  }
  function toggleVoiceConversation(){
    if(!settingsReady)return;
    if(settings.speechProvider==="local"){realtimeVoice.stop();window.dispatchEvent(new Event("olympus:local-mic"));return;}
    const current=realtimeVoice.getSnapshot();
    if(current.microphoneOn&&(current.active||current.connecting)){realtimeVoice.stop();return;}
    voicePreview.stop();realtimeVoice.stop();
    if(realtimeVoice.getSnapshot().muted)realtimeVoice.mute();
    updateVoicePreferences({autoSpeak:true});
    void realtimeVoice.applyPreferences({...settings,autoSpeak:true});
    void realtimeVoice.start();
  }

  const [voiceFilter, setVoiceFilter] = useState<{status:OperationalStatus|"ALL"; revision:number}>({status:"ALL",revision:0});
  const { mode, setMode, cycleMode } = useDashboardMode();
  // Subscribed here, not only inside the panels that display them, so both
  // scans keep running in every mode and Project mode opens on fresh data.
  useActionQueue();
  usePantheon();
  /**
   * The project whose detail is open in Project mode. Held in the session view
   * store rather than App state so a Command glance and back can restore it
   * (review U3); `selectMode` still decides when it is cleared.
   */
  const [projectView, setProjectView] = useViewSlice("project");
  const projectFilter = projectView.detailProjectId;
  const setProjectFilter = useCallback((detailProjectId: string | null) => {
    setProjectView(current => current.detailProjectId === detailProjectId ? current : { ...current, detailProjectId });
  }, [setProjectView]);
  /**
   * Leaving Project mode clears the open project so it never silently shows a
   * subset — unless the operator has typed work there (an unsent run task or
   * review notes), which would otherwise be stranded behind the board.
   */
  const releaseProjectFilter = useCallback(() => {
    if (!projectHasOpenWork(readViewSlice("project").detailProjectId)) setProjectFilter(null);
  }, [setProjectFilter]);

  // Project mode is what focus mode was, so the density props that used to read
  // a boolean now read the mode. One state, not two.
  const dense = mode === "project";
  const research = mode === "research";
  const command = mode === "command";
  const chatControls = isTauriRuntime() ? {
    session: chatSession, onNew: newChat, onOpen: openChat, onRename: renameChat,
    onDelete: deleteChat, onTitleSeen: syncChatTitle,
  } : undefined;
  const activateProjectChat=useCallback(()=>{if(!command){setProjectChatOpen(true);setProjectReplyReady(false);}},[command]);
  const changeProjectChat=useCallback((layout:"compact"|"expanded")=>{
    setProjectChatOpen(layout==="expanded");
    if(layout==="compact")requestAnimationFrame(()=>projectDockRef.current?.focus());
    else setProjectReplyReady(false);
  },[]);
  const wasChatPending=useRef(chatPending);
  const replyBeforeRequest=useRef<string>();
  useEffect(()=>{
    const latestReply=chat.filter(message=>message.role==="assistant").slice(-1)[0]?.id;
    if(chatPending&&!wasChatPending.current)replyBeforeRequest.current=latestReply;
    if(wasChatPending.current&&!chatPending&&!chatError&&!projectChatOpen&&latestReply&&latestReply!==replyBeforeRequest.current)setProjectReplyReady(true);
    wasChatPending.current=chatPending;
  },[chat,chatPending,chatError,projectChatOpen]);
  const armory = useCommandArmory(true);
  // Command's inspection state. Separate from conversation state by design:
  // selecting a lens, domain or capability never touches chat or drafts.
  const commandView = useCommandView(armory.capabilities, armory.missions);
  const { mission } = commandView;
  const openMission = useCallback((destination: Mission["destination"]) => {
    setMode(destination === "research" ? "research" : destination === "communications" ? "communications" : "project");
  }, []);

  // Stable handlers: AmbientDock re-subscribes its global shortcuts whenever
  // these change, and App re-renders on every poll that lands.
  const enterProject = useCallback((projectId: string) => {
    setProjectFilter(projectId);
    setMode("project");
  }, [setMode]);
  const openNote = useCallback((notePath: string) => void openVaultNote(notePath), []);
  const refreshDashboard = useCallback(() => void refreshAll(), [refreshAll]);
  const cycleDashboardMode = useCallback(() => {
    // Cycling is an explicit mode change, so it releases the project filter
    // for the same reason any other mode switch does.
    releaseProjectFilter();
    cycleMode();
  }, [cycleMode, releaseProjectFilter]);

  // Cross-surface navigation (services/navigation.ts). The target itself is
  // already parked in the view store; App only moves to the right mode.
  useEffect(() => subscribeToNavigation(request => {
    setResearchInspection(null);
    if (request.kind === "project") {
      setProjectFilter(request.projectId);
      setMode("project");
      return;
    }
    releaseProjectFilter();
    setMode(request.kind === "research" ? "research" : "communications");
  }), [setMode, setProjectFilter, releaseProjectFilter]);

  useEffect(() => {
    realtimeVoice.configure({
      answer: sendChatMessage,
      update: updateVoiceMessage,
      navigate: candidate => {
        const action=validateVoiceNavigation(candidate,projects);if(!action)return;
        // Navigation only. Never dispatch approval, execution, or vault mutation here.
        if (action.type === "show_projects") {
          const status = action.status ?? "ALL";
          if (status !== "ALL" && !operationalStatuses.includes(status)) return;
          setProjectFilter(null); setMode("project");
          setVoiceFilter(current => ({status,revision:current.revision+1}));
        } else if (["open_project","review_proposal"].includes(action.type) && "projectId" in action && projects.some(project => project.id === action.projectId)) {
          setProjectFilter(action.projectId); setMode("project");
        }
      }
    });
  }, [sendChatMessage, updateVoiceMessage, projects, setMode, setProjectFilter]);
  useEffect(() => { if(settingsReady)void realtimeVoice.applyPreferences(settings); }, [settings,settingsReady]);
  // Spoken through the same output-only path as a typed reply, so Auto Speak
  // governs it and the transcript keeps a Replay control either way. At most
  // once: turning Auto Speak on later must not replay it.
  const spokenBriefing = useRef<string | null>(null);
  useEffect(() => {
    if (!openingBriefing || spokenBriefing.current === openingBriefing.id) return;
    spokenBriefing.current = openingBriefing.id;
    // The browser runtime has no voice session to open; the text still lands.
    // After a voice failure this session it stays text: no retry loop (U2).
    if (settings.autoSpeak && isTauriRuntime() && realtimeVoice.getSnapshot().failures === 0) void realtimeVoice.replay(openingBriefing.text, openingBriefing.id);
  }, [openingBriefing, settings.autoSpeak]);
  useEffect(() => () => {realtimeVoice.stop();voicePreview.stop();}, []);

  // Switching modes by any other route clears the filter, so Project mode is
  // never silently showing a subset the operator did not ask for.
  function selectMode(next: DashboardMode) {
    setResearchInspection(null);
    if (next !== "project") {
      releaseProjectFilter();
    }
    setMode(next);
  }

  return (
    // `reducedMotion="user"` makes every `motion` component in the tree honour
    // the OS setting, including AnimatePresence inside LibraryPanel. Wiring it
    // per component would leave the ones nobody remembered to touch animating.
    <MotionConfig reducedMotion="user">
      <BackgroundLayer />
      <main className={`app-shell mode-${mode} ${dense ? "focus-mode" : ""}`} data-chat-layout={command ? chatLayout : projectChatOpen ? "expanded" : "compact"} data-project-chat={!command ? (projectChatOpen ? "open" : "closed") : undefined}>
      {/* Each region has its own error boundary, so one view failing to render
          never unmounts the header, the console or the write gate. The write
          gate sits outside every boundary. */}
      <div className="panel-slot panel-slot-header">
        <ErrorBoundary label="Header">
          <HeaderBar mode={mode} onSelectMode={selectMode} projects={projects} projectScan={projectScan} />
        </ErrorBoundary>
      </div>

      <div className="dashboard-body">
        <section className="main-grid">
          {/* An icon rail. The "Tools" heading and the labels came out with the
              column width — at 44px the icons are the whole affordance, and
              each row already carries a title attribute. */}
          <aside className="tools-rail dashboard-column panel-shell surface-chrome">
            <ErrorBoundary label="Tool rail">
              <div className="panel-slot panel-slot-tools">
                <ToolBelt tools={tools} compact />
              </div>
              <div className="panel-slot panel-slot-quickbar">
                <QuickbarPanel apps={quickApps} />
              </div>
            </ErrorBoundary>
          </aside>

          {command&&<ErrorBoundary label="Armory"><OlympusArmory projectNames={projects.filter(p=>p.path).map(p=>p.name)} capabilities={armory.capabilities} missions={armory.missions}
            workspace={<CommandWorkspace projects={projects.filter(project => project.path)} onProject={enterProject}
              onAllProjects={() => selectMode("project")} chats={chatControls}
              disabled={(chatPending && replyTarget?.state !== "writing") || (briefingPending && !briefCanSwitch) || voice.active || voice.connecting || !settingsReady}
              onConversation={() => {
                setChatLayout("expanded");
                requestAnimationFrame(() => window.dispatchEvent(new Event("olympus:focus-console")));
              }} />}
            error={armory.capabilitiesError} missionsError={armory.missionsError} preview={armory.preview} selectedAgent={commandView.agent}
            onSelectAgent={commandView.selectAgent} onDestination={destination=>selectMode(destination)}
            onInspectResearch={runId=>{setResearchInspection(previous=>({runId,revision:(previous?.revision??0)+1}));setMode("research");}}/></ErrorBoundary>}

          <section className="center-stack dashboard-column">
            {/* Research mode gives the whole column to the library. The other
                two keep the queue and the projects; the library rides along as
                its one-line strip. */}
            {/* Command is the instrument and nothing else — no list, no strip,
                no panel chrome. If a scrolling list appears here it has become
                Project mode with a different tab lit. */}
            {<div className="panel-slot panel-slot-instrument" hidden={!command}>
              <ErrorBoundary label="Command view">
                <CommandInstrument
                  missions={commandView.liveMissions} selectedMission={commandView.selectedMissionId} onSelectMission={commandView.selectMission}
                  flagship
                  onProjects={()=>selectMode("project")}
                  domainActions={{system:()=>setPreferencesOpen(true),research:()=>selectMode("research"),communications:()=>selectMode("communications")}}
                  active={command}
                  visualState={instrumentState(voice, chatError)}
                  voiceLevel={voice.level}
                  voiceSnapshot={voice} onSpokenRepliesToggle={toggleSpokenReplies} spokenReplies={settings.autoSpeak} voiceReady={settingsReady}
                  projects={projects}
                  capabilities={armory.capabilities}
                  capabilitiesError={armory.capabilitiesError}
                  view={commandView.view}
                  light={commandView.light}
                  activeDomains={commandView.activeDomains}
                  missionOperation={commandView.missionOperation}
                  working={commandView.working}
                  selectedDomain={commandView.selectedDomain}
                  selectedCapability={commandView.selectedCapability}
                  onHoverDomain={commandView.setHoverDomain}
                  onSelectDomain={commandView.setSelectedDomain}
                  onSelectCapability={commandView.setSelectedCapability}
                  previewLabel={armory.preview ? "Browser preview · synthetic capabilities" : null}
                  assistantPending={chatPending}
                  assistantProducing={chatProducing}
                  assistantModel={chatModel}
                  assistantFellBackFrom={chatFellBackFrom}
                  assistantCapability={chatCapability}
                />
              </ErrorBoundary>
              </div>}
            {command ? null : mode === "communications" ? <ErrorBoundary label="Communications view"><Communications onSettings={()=>setPreferencesOpen(true)} /></ErrorBoundary> : research ? (
              <div className="panel-slot panel-slot-library-resident">
                <ErrorBoundary label="Research view">
                  <LibraryPanel inspectionTarget={researchInspection}
                    onReturnToCommand={()=>{setResearchInspection(null);setMode("command")}} projects={projects}/>
                </ErrorBoundary>
              </div>
            ) : (
              <>
                <div className="panel-slot panel-slot-projects">
                  <ErrorBoundary label="Project view">
                    <ProjectsPanel
                      requestedStatus={voiceFilter}
                      projects={projects}
                      sessionBoundary={sessionBoundary}
                      noteWarnings={projectNoteWarnings}
                      focusMode={dense}
                      projectFilter={projectFilter}
                      onClearFilter={() => setProjectFilter(null)}
                      onFocusProject={enterProject}
                      onOpenNote={openNote}
                      projectScan={projectScan}
                      onRescan={rescanProjects}
                      demoData={demoData}
                      projectsRootPath={settings.projectsRootPath}
                    />
                  </ErrorBoundary>
                </div>

              </>
            )}
            <UsageSummary layout="dock" autoRefresh active={command}/>
          </section>

          {/* The console stays anchored while its transcript aperture opens upward. */}
          <section className="right-stack dashboard-column">
            {!command&&!projectChatOpen&&<button ref={projectDockRef} type="button" className="project-chat-dock" aria-label="Ask Olympus" aria-expanded={false} onClick={()=>window.dispatchEvent(new CustomEvent("olympus:focus-console"))}>
              <span aria-hidden="true" className="project-chat-dock-symbol">Ω</span><span>Ask Olympus…</span>
              <small role="status">{chatPending?"Working…":voice.active||voice.connecting?"Voice active":chatError?"Needs attention":projectReplyReady?"Reply ready":"Open conversation"}</small><span aria-hidden="true">↗</span>
            </button>}
            <div className="panel-slot panel-slot-chat">
              <ErrorBoundary label="Command console">
                <ChatPanel
                  companion={true}
                  onVoiceConversationToggle={toggleVoiceConversation}
                  onUseLocalVoice={()=>{if(settingsReady && settings.speechProvider!=="local"){
                    updateVoicePreferences({speechProvider:"local"});
                    void realtimeVoice.applyPreferences({...settings,speechProvider:"local"});
                  }}}
                  onOpenPreferences={()=>setPreferencesOpen(true)}
                  autoSpeak={settings.autoSpeak}
                  onAutoSpeakChange={autoSpeak=>updateVoicePreferences({autoSpeak})}
                  voiceSettingsReady={settingsReady}
                  retryStartup={retryStartup}
                  messages={chat}
                  onSendMessage={(text, attachment, requestedSkill) => { voicePreview.stop(); void realtimeVoice.sendText(text,isTauriRuntime(),{attachment,requestedSkill,scope:mode === "communications" ? "gmail-workspace" : undefined}); }}
                  pending={chatPending}
                  replyTarget={replyTarget}
                  unsavedReplies={unsavedReplies}
                  dismissReply={dismissReply}
                  error={chatError}
                  progress={chatProgress} onStop={cancelChat} inspectionProjects={projects.map(project => project.name)}
                  briefing={openingBriefing}
                  onNewBriefing={command ? requestBriefing : undefined}
                  briefingPending={briefingPending}
                  briefCanSwitch={briefCanSwitch}
                  onUseAvailableMail={useAvailableMail}
                  otherBriefPending={otherBriefPending}
                  returnToBrief={returnToBrief}
                  dismissBackgroundBrief={dismissBackgroundBrief}
                  previousBriefing={previousBriefing}
                  briefingNoUpdate={briefingNoUpdate}
                  briefingCompared={briefingCompared}
                  briefingNotice={briefingNotice}
                  briefMailWarning={briefMailWarning}
                  onCancelBriefing={cancelBriefing}
                  layout={command ? chatLayout : projectChatOpen ? "expanded" : "compact"}
                  onActivate={activateProjectChat}
                  collapseLabel={dense ? "Back to projects" : !command ? "Close console" : undefined}
                  onLayoutChange={command ? setChatLayout : changeProjectChat}
                  activeMissions={commandView.liveMissions} selectedMissionId={commandView.selectedMissionId} onSelectMission={commandView.selectMission} missionsError={armory.missionsError} missionsLoading={!armory.missions}
                  mission={mission}
                  capabilities={armory.capabilities}
                  suggestions={suggestionsFor(armory.capabilities).slice(0, 3)}
                  onOpenMission={openMission}
                  onDismissMission={commandView.dismissMission}
                  chats={chatControls}
                />
              </ErrorBoundary>
            </div>
          </section>
        </section>
      </div>

      <ErrorBoundary label="Status dock">
        <AmbientDock
          preferencesOpen={preferencesOpen} onPreferencesOpen={setPreferencesOpen}
          voicePreferences={settings} onVoicePreferences={updateVoicePreferences} settingsReady={settingsReady}
          chatPending={chatPending}
          onRefresh={refreshDashboard}
          mode={mode}
          onCycleMode={cycleDashboardMode}
        />
      </ErrorBoundary>
      <WriteConfirmDialog />
      </main>
    </MotionConfig>
  );
}

/**
 * The instrument's state from the voice transport and the reasoning turn.
 *
 * A voice-provider failure is not an instrument error: audio is one output
 * channel and text still works, so it stays in the console's voice row
 * (review U2). `error` is reserved for a failed reasoning request. With the
 * voice session idle, the reply's own pending/producing state decides.
 */
function instrumentState(voice: VoiceSnapshot, chatError: string | null): OlympusVisualState | undefined {
  if (voice.active) {
    if (voice.phase === "LISTENING") return "listening";
    if (voice.phase === "PROCESSING") return "thinking";
    if (voice.phase === "SPEAKING") return "speaking";
  }
  return chatError ? "error" : undefined;
}


export default App;
