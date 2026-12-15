import {briefingCoverage} from "../../services/briefingSynthesis";
import { briefDisplayed } from "../../services/displayedBrief";
import { LocalSpeechControl } from "./LocalSpeechControl";
import {CommandBrief} from "./CommandBrief";
import {BriefingDetails, BriefingReference, type ReadingItem} from "./BriefingDetails";
import {KeepMethod} from "./KeepMethod";
import {OutputOffer} from "./OutputPreview";
import {outputFromAnswer} from "../../services/armoryOutputs";
import {receiveArmoryPicks,type ArmoryPick} from "../../services/armoryNavigation";
import {SkillApproval} from "./SkillApproval";
import {ModelRouteControl,ModelAttribution} from "./ModelSettings";
import { realtimeVoice, voicePreview, useVoiceState } from "../../services/realtimeVoice";
import { isModalOpen, SHORTCUTS } from "../../services/shortcuts";
import { ReplyModeToggle } from "./ReplyModeToggle";
import { Mic, MicOff, Volume2, VolumeX, Square, Keyboard, Copy, Check } from "lucide-react";
import { ChevronRight, X, Settings2, Paperclip, Maximize2, Minimize2 } from "lucide-react";
import type { CSSProperties } from "react";
import { Fragment, memo, useMemo, useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ConversationMessage, TurnAttachment } from "../../types";
import { attachmentTitle, turnDisplay } from "../../services/turnAttachment";
import { CONSOLE, consoleStepBack, liveConversationStart } from "../../services/commandConsole";
import type { ConsoleMode } from "../../services/commandConsole";
import { useConversationScroll } from "../../hooks/useConversationScroll";
import { useConversationStream } from "../../services/conversationStream";
import { subscribeToInstrumentEvents } from "../../services/instrumentEvents";
import { daySeparators, importedTimeLabel, isBriefing } from "../../services/conversationHistory";
import { describeVoiceFailure } from "../../services/voiceFailure";
import { openExternalLink } from "../../services/externalLink";
import { openResearchEntry } from "../../services/navigation";
import { formatWhen } from "../../services/time";
import { isTauriRuntime } from "../../services/launcher";
import type { CapabilitySnapshot, Mission, Suggestion } from "../../services/capabilities";
import { ActiveMissionList } from "./PantheonMissions";
import { ChatHistory, ChatSessionBar, type ChatControls } from "./ChatHistory";
import { chatTitle } from "../../services/conversations";
import { requestGmailSettings, type BriefMailWarning } from "../../services/gmail";
import { MissionView } from "./MissionView";
import "./command.css";
import "./commandArmory.css";
import "./conversationPanel.css";

// Links leave through the same guarded opener as the library, never by
// navigating the app window (review F6).
const consoleMarkdownComponents: import("react-markdown").Components = {
  a: ({ children, href }) => <a href={href} rel="noopener noreferrer" onClick={event => openExternalLink(event, href)}>{children}</a>,
  img: ({ alt, src }) => <a href={typeof src === "string" ? src : undefined} rel="noopener noreferrer"
    onClick={event => openExternalLink(event, typeof src === "string" ? src : undefined)}>{alt || "View image"}</a>
};

/** The briefing's first sentence, for the dormant preview line. */
function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const end = flat.search(/[.!?](\s|$)/);
  const sentence = end >= 0 ? flat.slice(0, end + 1) : flat;
  return sentence.length > 140 ? `${sentence.slice(0, 139).trimEnd()}…` : sentence;
}

interface ChatPanelProps {
  companion?: boolean;
  onActivate?: () => void;
  collapseLabel?: string;
  onUseLocalVoice?:()=>void;
  onVoiceConversationToggle?:()=>void;
  onOpenPreferences?:()=>void;
  autoSpeak?:boolean;
  onAutoSpeakChange?:(enabled:boolean)=>void;
  /** Settings and conversation history have hydrated; nothing is sent before. */
  voiceSettingsReady?:boolean;
  messages: ConversationMessage[];
  /** The operator's words, and what they attached; the two are stored apart. */
  onSendMessage: (message: string, attachment?: TurnAttachment, requestedSkill?: import("../../types").RequestedSkill) => void;
  pending?: boolean;
  unsavedReplies?: ReadonlyMap<string, ConversationMessage>;
  retryStartup?: () => void;
  replyTarget?: {id:string;state:"writing"|"saved"|"interrupted"|"unsaved"} | null;
  dismissReply?: () => void;
  progress?: string | null;
  onStop?: () => void;
  inspectionProjects?: string[];
  error?: string | null;
  /** This launch's opening briefing, until the operator has seen it (review U10). */
  onNewBriefing?: () => Promise<void>;
  briefingPending?: boolean;
  briefCanSwitch?: boolean;
  onUseAvailableMail?: () => void;
  otherBriefPending?: boolean;
  returnToBrief?: string | null;
  dismissBackgroundBrief?: () => void;
  previousBriefing?: ConversationMessage | null;
  briefingNoUpdate?: boolean;
  briefingCompared?: boolean;
  briefingNotice?: string | null;
  briefMailWarning?: BriefMailWarning | null;
  onCancelBriefing?:()=>Promise<void>;
  briefing?: { id: string; text: string } | null;
  /**
   * `expanded` fills Command's right column: header, conversation or idle
   * state, Mission View, pinned composer. `compact` is the anchored console.
   * Only the layout changes; conversation, drafts and voice are the same state.
   */
  layout?: "compact" | "expanded";
  onLayoutChange?: (layout: "compact" | "expanded") => void;
  activeMissions?: Mission[];
  selectedMissionId?: string | null;
  onSelectMission?: (id:string)=>void;
  missionsError?: string | null;
  missionsLoading?: boolean;
  mission?: Mission | null;
  capabilities?: CapabilitySnapshot | null;
  suggestions?: Suggestion[];
  onOpenMission?: (destination: Mission["destination"]) => void;
  onDismissMission?: (id: string) => void;
  /** Separate chats: the open one, New chat and the chat list. */
  chats?: ChatControls;
}

export function ChatPanel({ companion = false, onUseLocalVoice, onVoiceConversationToggle, messages, onSendMessage, pending = false, progress = null, onStop, inspectionProjects = [], error = null,onOpenPreferences,autoSpeak=false,onAutoSpeakChange,voiceSettingsReady=true,briefing=null,onNewBriefing,briefingPending=false,previousBriefing=null,briefingNoUpdate=false,briefingCompared=false,onCancelBriefing,
  activeMissions = [], selectedMissionId = null, onSelectMission, missionsError = null, missionsLoading = false, briefingNotice, briefMailWarning,
  briefCanSwitch = false, otherBriefPending = false, returnToBrief, dismissBackgroundBrief, onUseAvailableMail, replyTarget, dismissReply, retryStartup, unsavedReplies,
  layout = "compact", onLayoutChange, onActivate, collapseLabel, mission = null, capabilities = null, suggestions = [], onOpenMission, onDismissMission, chats }: ChatPanelProps) {
  const expanded = layout === "expanded";
  const conversationPanel = companion && expanded;
  const [wide, setWide] = useState(false);
  const voice = useVoiceState();
  const microphoneActive=voice.microphoneOn&&(voice.active||voice.connecting);
  const micLive=voice.microphoneOn&&voice.active&&voice.microphoneCapturing===true;
  const [briefingSeen, setBriefingSeen] = useState<string | null>(null);
  const [mode, setMode] = useState<ConsoleMode>(conversationPanel && onNewBriefing ? "engaged" : "dormant");
  const [draft, setDraft] = useState("");
  const [dismissedMail, dismissMail] = useState<BriefMailWarning | null>(null);
  const [picked,setPicked]=useState<ArmoryPick|null>(null);
  useLayoutEffect(()=>receiveArmoryPicks(pick=>{
    if(!chats || chats.session.temporary)return false;
    setPicked(pick);
    return true;
  }),[chats?.session.id,chats?.session.temporary]);
  const [projectContext, setProjectContext] = useState<TurnAttachment | null>(null);
  const [liveStart, setLiveStart] = useState(() => liveConversationStart(messages));
  const pageStart = Math.max(0, messages.length - CONSOLE.historyPage);
  const [historyStart, setHistoryStart] = useState(pageStart);
  const [responseReady, setResponseReady] = useState(false);
  const [signal, setSignal] = useState<string | null>(null);
  const waitingForReply = useRef(false);
  const launchedAt = useRef(Date.now());
  const [conversationOpened, setConversationOpened] = useState(Boolean(conversationPanel && onNewBriefing));
  const [chatsOpen, setChatsOpen] = useState(false);
  // This reading aid stays entirely in the view. It is never a turn attachment.
  const [reference, setReference] = useState<ReadingItem | null>(null);
  const commandExpanded = Boolean(conversationPanel && onNewBriefing);
  const approvalCount = activeMissions.filter(mission => mission.approval?.required).length;
  useLayoutEffect(() => {
    if (commandExpanded) setConversationOpened(true);
  }, [commandExpanded]);
  // Unsent text and its source belong together. Never carry either to a
  // different chat, or retain a temporary or deleted chat's draft.
  const drafts = useRef(new Map<string, { text: string; context: TurnAttachment | null; first: boolean }>());
  const firstMessage = useRef(false);
  const resumeDraft = useRef<string | null>(null);
  const previousSession = useRef(chats?.session);
  useEffect(() => {
    const forget = (event: Event) => {
      const id = (event as CustomEvent).detail?.deleted;
      if (!id) return;
      drafts.current.delete(id);
      if (previousSession.current?.id === id) previousSession.current = undefined;
    };
    window.addEventListener("olympus:chats-changed", forget);
    return () => window.removeEventListener("olympus:chats-changed", forget);
  }, []);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const streamText = useConversationStream();
  const scroll = useConversationScroll(mode !== "dormant" && (!conversationPanel || conversationOpened));
  const savedReading = useRef({top:0,following:true});
  useLayoutEffect(() => {
    const previous = previousSession.current;
    const next = chats?.session;
    if (previous?.id === next?.id) return;
    if (previous && !previous.temporary && (draft || projectContext)) {
      drafts.current.set(previous.id, { text: draft, context: projectContext, first: firstMessage.current });
    }
    const key = resumeDraft.current ?? next?.id;
    resumeDraft.current = null;
    const restore = key && !next?.temporary ? drafts.current.get(key) : undefined;
    if (key && restore) drafts.current.delete(key);
    previousSession.current = next;
    setReference(null);
    setDraft(restore?.text ?? "");
    setPicked(null);
    setProjectContext(restore?.context ?? null);
    setHistoryStart(pageStart);
    setLiveStart(liveConversationStart(messages));
    savedReading.current.following = true;
    scroll.latest();
  }, [chats?.session.id]);
  // An empty new session has no SQLite row to reopen. Keep its unsent
  // content in this window and resume it only on an explicit choice.
  useLayoutEffect(() => {
    firstMessage.current = !chats?.session.title && messages.length === 0;
  }, [chats?.session.title, messages.length]);
  function showOverview() {
    if(!conversationOpened)return;
    savedReading.current={top:scroll.viewportRef.current?.scrollTop??0,following:scroll.following.current};
    setConversationOpened(false);
  }
  useLayoutEffect(()=>{
    if(!conversationPanel||!conversationOpened)return;
    if(savedReading.current.following)scroll.latest();
    else {scroll.interrupt();if(scroll.viewportRef.current)scroll.viewportRef.current.scrollTop=savedReading.current.top;}
  },[conversationPanel,conversationOpened]);
  // Cap the first render too. Waiting for a layout effect would still mount
  // the entire previous page when switching from an empty or short chat.
  // The start stays fixed while replies arrive so readers keep their place.
  const start = previousSession.current?.id !== chats?.session.id ? pageStart : Math.min(historyStart, pageStart);
  const visibleMessages = conversationPanel || mode === "transcript" ? messages.slice(start) : messages.slice(liveStart);
  const liveInput = voice.active && voice.captionsEnabled && voice.inputMessageId && !messages.some(message => message.id === voice.inputMessageId)
    ? {id:voice.inputMessageId,role:"user" as const,content:voice.inputText || "Listening…",timestamp:"",voice:{kind:"input" as const}} : null;
  const renderedMessages = liveInput ? [...visibleMessages,liveInput] : visibleMessages;
  const briefingReady = Boolean(briefing && briefing.id !== briefingSeen && mode === "dormant");
  const elsewhere = replyTarget && replyTarget.id !== chats?.session.id ? replyTarget : null;
  const writingElsewhere = elsewhere?.state === "writing";
  const hasHeader = expanded || !!onLayoutChange;
  const stopReply = pending && !writingElsewhere && onStop ?
    <button className="console-briefing-action console-stop-reply" type="button" onClick={onStop} title="Stop this reply">
      <Square aria-hidden="true" size={10} fill="currentColor"/>Stop
    </button> : null;
  const replying = pending ? (writingElsewhere ? "BUSY" : streamText ? "RESPONDING" : "PROCESSING") : null;
  // "Responding" is text arriving; "Speaking" is only ever audio (review D6).
  const status = voice.connecting ? "CONNECTING VOICE"
    : voice.active && voice.phase === "SPEAKING" ? "SPEAKING"
    : voice.active && voice.phase === "LISTENING" ? "LISTENING"
    : voice.active && voice.phase === "PROCESSING" ? replying ?? (voice.microphoneOn ? "PROCESSING" : "PREPARING AUDIO")
    : replying ?? (error ? "RESPONSE ERROR"
    : briefingReady ? "BRIEFING READY"
    : responseReady ? "RESPONSE READY"
    : voice.active ? (voice.microphoneOn ? "LISTENING" : "AUDIO READY")
    : voice.error ? "AUDIO UNAVAILABLE"
    : "OLYMPUS READY");
  const voiceFailure = voice.error && !voice.active && !voice.connecting ? describeVoiceFailure(voice.error) : null;
  const separators = daySeparators(renderedMessages.map(message => "at" in message ? message.at : undefined));
  const lastId = renderedMessages[renderedMessages.length - 1]?.id;
  // A reply in flight belongs to the chat it was asked in, so the chat cannot
  // change under it.
  const [openBriefError, setOpenBriefError] = useState<string | null>(null);
  const [openReplyError, setOpenReplyError] = useState<string | null>(null);
  useEffect(()=>setOpenReplyError(null),[elsewhere?.id,elsewhere?.state]);
  useEffect(() => setOpenBriefError(null), [returnToBrief]);
  const chatSwitchDisabled = (pending && replyTarget?.state !== "writing") || (briefingPending && !briefCanSwitch) || voice.active || voice.connecting || !voiceSettingsReady;
  const chatOpened = () => { setChatsOpen(false); setConversationOpened(true); showLive(); };
  const quietPlayback = !isTauriRuntime() ? "Not spoken · audio plays in the desktop app" : "Not spoken";
  // Expanded and nothing said this launch: a calm ready state instead of old
  // history. History and the briefing stay one click away.
  const spokenThisLaunch = messages.some(message => !isBriefing(message) && message.at && Date.parse(message.at) >= launchedAt.current - 5_000);
  const idle = conversationPanel ? !conversationOpened : expanded && !conversationOpened && !spokenThisLaunch && !pending && !liveInput && !error;

  function showLive(smooth = false) {
    if(conversationPanel){savedReading.current.following=true;setConversationOpened(true);}
    setMode("engaged"); setLiveStart(liveConversationStart(messages)); setResponseReady(false); scroll.latest(smooth);
  }
  function stepBack() {
    if (conversationPanel) return;
    if (mode === "transcript") showLive();
    else if (!expanded) { setMode(consoleStepBack(mode)); panelRef.current?.focus(); }
  }
  function showHistory() {
    setConversationOpened(true);
    scroll.preserve(); if(!conversationPanel)setHistoryStart(Math.max(0, liveStart - CONSOLE.historyPage)); setMode("transcript");
  }
  const wasVoiceActive=useRef(false);
  useEffect(() => {
    const active=voice.active||voice.connecting;
    if (active) {setConversationOpened(true);if(!wasVoiceActive.current)onActivate?.();}
    wasVoiceActive.current=active;
    if ((voice.active || voice.connecting) && mode === "dormant") { setMode("engaged"); setLiveStart(liveConversationStart(messages)); }
  }, [voice.active, voice.connecting,onActivate]);
  // The expanded workspace is never dormant: it is the conversation's home.
  useEffect(() => { if (expanded && mode === "dormant") { setMode("engaged"); setLiveStart(liveConversationStart(messages)); } }, [expanded, mode]);
  // Compacting is a deliberate "get out of the way": back to the command bar.
  const previousLayout = useRef(layout);
  useEffect(() => { if (previousLayout.current === "expanded" && layout === "compact") setMode("dormant"); previousLayout.current = layout; }, [layout]);
  // Opening the console is how the briefing is read; it is then no longer news.
  useEffect(() => { if (mode !== "dormant" && briefing) setBriefingSeen(briefing.id); }, [mode, briefing]);
  useEffect(() => {
    const shortcut = (event:KeyboardEvent) => {
      if (SHORTCUTS.microphone.matches(event)) {
        if (isModalOpen()) return;
        event.preventDefault();
        if(!voiceSettingsReady)return;
        if(onVoiceConversationToggle){onVoiceConversationToggle();return;}
        const state=realtimeVoice.getSnapshot();
        if (state.microphoneOn&&(state.active||state.connecting)) realtimeVoice.stop(); else { voicePreview.stop(); realtimeVoice.stop(); void realtimeVoice.start(); }
      }
    };
    window.addEventListener("keydown",shortcut);return () => window.removeEventListener("keydown",shortcut);
  }, [onVoiceConversationToggle,voiceSettingsReady]);
  function submit() {
    if (!draft.trim() || pending || !voiceSettingsReady) return;
    waitingForReply.current = true;
    if (briefing) setBriefingSeen(briefing.id);
    setConversationOpened(true);
    showLive(); onSendMessage(draft, projectContext ?? undefined,picked?{id:picked.id,revision:picked.revision}:undefined);
    setPicked(null); setDraft(""); setProjectContext(null);
  }
  useLayoutEffect(() => {
    if (mode === "engaged" && scroll.following.current) setLiveStart(liveConversationStart(messages));
  }, [messages, mode, scroll.isFollowing]);
  useEffect(() => {
    if (waitingForReply.current && !pending && (error || messages[messages.length - 1]?.role === "assistant")) {
      waitingForReply.current = false; setResponseReady(!error && mode === "dormant");
    }
  }, [messages, pending, error, mode]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const unsubscribe = subscribeToInstrumentEvents(event => {
      if (event !== "command-received" && event !== "response-start") return;
      setSignal(event); clearTimeout(timer); timer = setTimeout(() => setSignal(null), CONSOLE.signalMs);
    });
    return () => { unsubscribe(); clearTimeout(timer); };
  }, []);
  useEffect(() => {
    const focusConsole = (event?: Event) => {
      onActivate?.();
      setChatsOpen(false);
      setConversationOpened(true);
      setMode("engaged");
      const detail = (event as CustomEvent<{label:string;context:string;prompt:string;heading?:string;kind?:string;projectId?:string}> | undefined)?.detail;
      if (detail && typeof detail.context === "string" && typeof detail.label === "string") {
        // Communications attaches a thread reference under its own heading.
        const kind = detail.kind === "gmail-thread" ? "gmail-thread" : "project-snapshot";
        setProjectContext({kind,label:detail.label,context:detail.context,heading:typeof detail.heading === "string" ? detail.heading : "Project board snapshot",projectId:typeof detail.projectId==="string"?detail.projectId:undefined});
        setDraft(current => current.trim() ? current : detail.prompt || "Review this project with me.");
        setMode("engaged");
      }
      if (detail && !detail.context && typeof detail.prompt === "string") { setDraft(current=>current.trim()?`${current}\n\n${detail.prompt}`:detail.prompt); setProjectContext(null); setMode("engaged"); }
      requestAnimationFrame(()=>inputRef.current?.focus());
    };
    const shortcut = (event: KeyboardEvent) => {
      if (SHORTCUTS.console.matches(event)) {
        if (isModalOpen()) return;
        event.preventDefault(); focusConsole();
      }
    };
    window.addEventListener("olympus:focus-console", focusConsole);
    window.addEventListener("keydown", shortcut);
    return () => { window.removeEventListener("olympus:focus-console", focusConsole); window.removeEventListener("keydown", shortcut); };
  }, [onActivate]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if ((event.target as Element)?.closest?.(".modal-backdrop, .ambient-bottom-right")) return;
      if (!expanded && mode === "engaged" && !panelRef.current?.contains(event.target as Node)) setMode("dormant");
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [mode, expanded]);





  const inspectionControl = inspectionProjects.length > 0 && <details className="console-inspect-project"><summary>Inspect a project (read-only)</summary><label>Project <select aria-label="Inspect a project read-only" defaultValue="" onChange={event => { const name=event.target.value; if(name) { setDraft(`/inspect ${name}: Find one small issue and explain the smallest fix with file evidence.`); setConversationOpened(true); setMode("engaged"); requestAnimationFrame(() => inputRef.current?.focus()); } event.target.value=""; }}><option value="">Choose project…</option>{inspectionProjects.map(name=><option key={name} value={name}>{name}</option>)}</select></label><small>Read-only source review. Picks files through your Claude subscription (Codex as the backup); at most three file reads plus an answer, within four minutes. Review the request, then Send.</small></details>;

  return (
    <section ref={panelRef} tabIndex={-1} className="command-console" data-mode={mode} data-layout={layout} data-conversation-panel={conversationPanel || undefined} data-panel-view={conversationPanel ? (conversationOpened?"conversation":"overview") : undefined} data-idle={idle || undefined} data-signal={signal ?? undefined}
      data-wide-chat={wide && conversationPanel && conversationOpened && !collapseLabel || undefined}
      aria-label="Olympus Command Console" style={{ "--console-transition": `${CONSOLE.transitionMs}ms`, "--console-signal": `${CONSOLE.signalMs}ms` } as CSSProperties}
      onKeyDown={event => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          if (chatsOpen) setChatsOpen(false);
          else if (wide && conversationPanel && !collapseLabel && conversationOpened && window.matchMedia("(min-width:1201px)").matches) setWide(false);
          else stepBack();
        }
      }}>
      <SkillApproval/>
      {hasHeader && <header className="console-workspace-header">
        <span className="console-workspace-mark" aria-hidden="true">Ω</span>
        <div className="console-workspace-title"><strong>OLYMPUS</strong>
          <span role="status" className="console-status" data-status={status.toLowerCase().replace(/\s+/g, "-")}>{status.replace(/^OLYMPUS /, "")}</span></div>
        {(pending || voice.active || voice.connecting) && <ActivityTrace level={voice.active ? voice.level : 0} busy />}
        <div className="console-header-actions">
          {stopReply ?? (onNewBriefing && <button type="button" className="console-briefing-action" disabled={briefingPending || pending || voice.active || voice.connecting || !voiceSettingsReady || !isTauriRuntime()} title={!isTauriRuntime() ? "Live briefings require the desktop app" : "Refresh project records and give a new situation briefing"} onClick={() => { setConversationOpened(true); showLive(); void onNewBriefing(); }}>{briefingPending ? "Refreshing…" : "New briefing"}</button>)}
          {onLayoutChange && <button type="button" className={expanded ? "ghost-icon-action" : "ghost-action console-restore"} aria-label={expanded ? collapseLabel ?? "Compact console" : "Expand conversation"} title={expanded ? collapseLabel ?? "Compact console" : "Expand conversation"} onClick={() => { onLayoutChange(expanded ? "compact" : "expanded"); if(!collapseLabel)requestAnimationFrame(() => panelRef.current?.querySelector<HTMLButtonElement>(".console-header-actions button:last-child")?.focus()); }}>{expanded ? <><Minimize2 size={14} />{collapseLabel&&<span>{collapseLabel}</span>}</> : <><Maximize2 size={14} /> Expand</>}</button>}
        </div>
      </header>}
      {conversationPanel && <>
        <div className="conversation-view-switch" role="group" aria-label="Olympus panel view">
          <button type="button" aria-label="Overview" aria-pressed={!conversationOpened} onClick={showOverview}
            aria-description={approvalCount ? `${approvalCount} awaiting approval` : undefined}>
            Overview{approvalCount ? <span className="approval-count" role="status"> · {approvalCount} to review</span>
              : activeMissions.length > 0 && <span> · {activeMissions.length}</span>}
          </button>
          <button type="button" aria-pressed={conversationOpened} onClick={()=>setConversationOpened(true)}>Conversation</button>
        </div>

      </>}
      {pending && !writingElsewhere && (progress || !hasHeader) && <div className="console-inspection-status" role="status">
        <span>{progress ?? (streamText ? "Replying…" : "Preparing response…")}</span>
        {!hasHeader && stopReply}
      </div>}
      {expanded && companion && !conversationOpened && activeMissions.length > 0 && <ActiveMissionList missions={activeMissions} selected={selectedMissionId} onSelect={onSelectMission} capabilities={capabilities} onOpen={onOpenMission} error={missionsError} loading={missionsLoading}/>}
      {expanded && mission && !companion && <MissionView mission={mission} capabilities={capabilities} onOpen={onOpenMission} onDismiss={onDismissMission} />}
      {!expanded && mission && <MissionView mission={mission} capabilities={capabilities} compact />}
      {idle && <div className="console-idle" data-command-brief={companion || undefined}>
        {companion && <CommandBrief missions={activeMissions} error={missionsError} loading={missionsLoading}/> }
        {!companion && inspectionControl}
        {!companion && <><p className="console-idle__title">“What would you like to work on?”</p><span className="console-welcome-rule" aria-hidden="true"/>{!companion && <p className="console-idle__description">I can help you research, plan, analyze, build, or coordinate complex work. Tell me what you’d like to accomplish, and we can work through it together.</p>}
        {briefing && <button type="button" className="console-idle__briefing" onClick={() => { setConversationOpened(true); showLive(); }}>
          <span>Opening briefing</span>{firstSentence(briefing.text)}</button>}
        {suggestions.length > 0 && <div className="console-suggestions" role="list" aria-label="Suggested requests">
          {suggestions.map(suggestion => <button key={suggestion.id} role="listitem" type="button" className="console-suggestion"
            title={`Fills the composer · uses ${suggestion.requires.join(", ")}`}
            onClick={() => { setDraft(suggestion.prompt); inputRef.current?.focus(); }}>{suggestion.label}</button>)}
        </div>}
        </>}
        {!companion && messages.length > 0 && <button type="button" className="console-idle__history" onClick={showHistory}>↑ Earlier conversation · {messages.length} messages</button>}
      </div>}
      {((conversationPanel) || (mode !== "dormant" && !idle)) && <div className="console-aperture" hidden={conversationPanel && !conversationOpened}>
        {!expanded && <header className="console-header">
          <span>{mode === "transcript" ? "TRANSCRIPT" : "LIVE CONVERSATION"}</span>
          <div className="console-header-actions">
          {onNewBriefing && <button type="button" className="console-briefing-action" disabled={briefingPending || pending || voice.active || voice.connecting || !voiceSettingsReady || !isTauriRuntime()} title={!isTauriRuntime() ? "Live briefings require the desktop app" : "Refresh project records and give a new situation briefing"} onClick={() => { setConversationOpened(true); showLive(); void onNewBriefing(); }}>{briefingPending ? "Refreshing…" : "New briefing"}</button>}
            <button type="button" className="ghost-icon-action" aria-label={mode === "transcript" ? "Return to live conversation" : "Minimize console"}
              onClick={stepBack}><X size={15} /></button>
          </div>
        </header>}
        {chats && <ChatSessionBar chats={chats} title={chatTitle(chats.session, messages)} disabled={chatSwitchDisabled}
          wide={wide} onWide={conversationPanel && !collapseLabel ? () => setWide(value=>!value) : undefined}
          open={chatsOpen} onToggle={() => setChatsOpen(value => !value)} onOpened={chatOpened} />}
        {chats && chatsOpen && <ChatHistory chats={chats} disabled={chatSwitchDisabled} onClose={() => setChatsOpen(false)} onOpened={chatOpened}
          drafts={[...drafts.current].reverse().filter(([, entry]) => entry.first).map(([id, entry]) => ({
            id, preview: entry.text.trim().slice(0, 100) || entry.context?.label || "Untitled",
            resume: () => {
              const reason = chats.onNew(false);
              if (!reason) resumeDraft.current = id;
              return reason;
            },
          }))} />}
        {reference && !chatsOpen && conversationPanel && (previousBriefing?.id === reference.messageId || messages.some(message => message.id === reference.messageId)) &&
          <BriefingReference selection={reference} onClose={() => setReference(null)} />}
        <div className="console-history-controls" hidden={conversationPanel || chatsOpen}>
          {mode === "engaged" ? <button type="button" onClick={showHistory}>↑ Earlier conversation{liveStart > 0 ? ` · ${liveStart} messages` : ""}</button> :
            <button type="button" onClick={() => showLive(true)}>↓ Return to latest</button>}
        </div>
        {briefMailWarning && briefMailWarning !== dismissedMail && !chatsOpen &&
          <aside className="console-brief-preview" aria-label="Brief mail coverage">
            <p role="status">{briefMailWarning.text}</p>
            {briefMailWarning.settings && onOpenPreferences &&
              <button className="ghost-action" type="button" onClick={() => { requestGmailSettings(); onOpenPreferences(); }}>Gmail settings</button>}
            <button className="ghost-action" type="button" onClick={() => dismissMail(briefMailWarning)}>Dismiss</button>
          </aside>}
        {elsewhere && chats && !chatsOpen &&
          <aside className="console-brief-preview console-reply-notice" aria-label="Reply in another chat">
            <p role="status">{openReplyError ?? (writingElsewhere ? "Replying in another chat. You can draft here." :
              elsewhere.state === "saved" ? "Your reply is ready in the original chat." :
              elsewhere.state === "unsaved" ? "Olympus couldn't save the reply. Open the original chat to copy it before closing Olympus." : "The reply in your original chat was interrupted.")}</p>
            <button className="ghost-action" type="button" disabled={chatSwitchDisabled}
              onClick={()=>void chats.onOpen(elsewhere.id, "").then(reason=>{
                if (reason === null) chatOpened();
                else if (reason) setOpenReplyError("Couldn’t open the original chat. Try again.");
              })}>{elsewhere.state==="unsaved"?"Open chat":"Open reply"}</button>
            {writingElsewhere ? onStop && <button className="ghost-action" type="button" onClick={onStop}>Stop</button>
              : <button className="ghost-action" type="button" onClick={dismissReply}>Dismiss</button>}
          </aside>}
        {returnToBrief && chats && !chats.session.temporary && !chatsOpen &&
          <aside className="console-brief-preview" aria-label="Brief saved">
            <p role="status">{openBriefError ?? "Your brief is ready in the original chat."}</p>
            <button className="ghost-action" type="button" disabled={chatSwitchDisabled}
              onClick={()=>void chats.onOpen(returnToBrief, "").then(reason=>{
                if (reason === null) chatOpened();
                else if (reason) setOpenBriefError(reason);
              })}>Open brief</button>
            <button className="ghost-action" type="button" onClick={dismissBackgroundBrief}>Dismiss</button>
          </aside>}
        {(briefingPending||previousBriefing||briefingNoUpdate||briefingCompared||briefingNotice)&&<aside className="console-brief-preview" aria-label="Briefing update">
          <p role="status">{briefingNotice ?? (otherBriefPending?"Preparing the brief in your original chat.":briefingPending?"Reviewing changes and relevant context…":briefingCompared?"Comparison complete. No new brief was published.":briefingNoUpdate?"Review complete. Nothing new to surface from the sources checked.":"Previous brief · ready to refresh")}</p>
          {briefingPending&&onUseAvailableMail&&<button type="button" className="ghost-action" onClick={onUseAvailableMail}>Use available mail</button>}
          {briefingPending&&onCancelBriefing&&<button type="button" className="ghost-action" onClick={()=>void onCancelBriefing()}>Cancel briefing</button>}
          {previousBriefing&&<details key={previousBriefing.id}><summary>Last completed brief{previousBriefing.at?` · ${new Date(previousBriefing.at).toLocaleString()}`:""}</summary><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={consoleMarkdownComponents}>{previousBriefing.content}</ReactMarkdown>
            <BriefingDetails messageId={previousBriefing.id} spoken={previousBriefing.content} onPin={conversationPanel ? value=>{
              const preview = panelRef.current?.querySelector<HTMLDetailsElement>('aside[aria-label="Briefing update"] > details');
              if (preview) preview.open = false;
              setReference(value);
            } : undefined}/>
          </details>}
        </aside>}
        <div ref={scroll.viewportRef} hidden={chatsOpen} className="console-viewport" role="log" aria-label={mode === "transcript" ? "Conversation transcript" : "Recent conversation"}
          aria-live="off" tabIndex={0} onScroll={()=>{if(!conversationPanel||conversationOpened)scroll.onScroll();}}
          onWheel={event => { if (event.deltaY < 0) scroll.interrupt(); }}
          onClickCapture={event => { if ((event.target as HTMLElement).closest("summary")) scroll.interrupt(); }}
          onTouchStart={scroll.interrupt}
          onKeyDown={event => { if (["ArrowUp", "PageUp", "Home"].includes(event.key) || (["Enter", " "].includes(event.key) && (event.target as HTMLElement).closest("summary"))) scroll.interrupt(); }}>
          <div ref={scroll.contentRef} className="console-messages">
            {(conversationPanel || mode === "transcript") && start > 0 && <button type="button" className="console-load-history"
              onClick={() => { scroll.preserve(); setHistoryStart(Math.max(0, start - CONSOLE.historyPage)); }}>
              ↑ Load earlier · {start} messages</button>}
            {renderedMessages.map((message,index) => {
              const copy = message.role === "user" && unsavedReplies?.get(message.id);
              return <Fragment key={message.id}>
              {separators[index] && <p className="console-day-separator" role="separator" aria-label={separators[index]!}><span>{separators[index]}</span></p>}
              <ConversationBubble canTeach={chats?.session.temporary===false} message={message} readingView={conversationPanel} onPin={conversationPanel ? setReference : undefined}
              sameSpeaker={index > 0 && !separators[index] && renderedMessages[index-1].role === message.role} live={message === liveInput}
              latest={conversationPanel || (message.id === lastId && !pending)} textReplies={!autoSpeak} quietPlayback={quietPlayback}
              speaking={voice.phase === "SPEAKING" && voice.outputMessageId === message.id}
              />
              {copy && !messages.some(m=>m.id===copy.id) && <UnsavedReply message={copy}/>}
            </Fragment>})}
            {pending && !writingElsewhere && streamText && <article className="conversation-bubble assistant console-stream" data-message-id="stream">
              <p className="console-message-label"><span className="console-omega" aria-hidden="true">Ω</span>OLYMPUS</p>
              <div className="console-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={consoleMarkdownComponents}>{streamText}</ReactMarkdown></div>
            </article>}
            {error && <p className="console-error" role="alert">{error}
              {retryStartup && <button type="button" className="ghost-action" onClick={retryStartup}>Retry loading</button>}
            </p>}
            {renderedMessages.length === 0 && !pending && !previousBriefing && !briefingPending && !error && <p className="console-empty">What would you like to work on?</p>}
          </div>
        </div>
        {!scroll.isFollowing && !chatsOpen && <button type="button" className="console-latest" onClick={() => scroll.latest(true)}>{conversationPanel?"↓ Latest reply":"↓ Latest"}</button>}
      </div>}
      <div className="console-command-bar">
        {companion && !conversationOpened && inspectionControl}
        <div className="console-status-line"><span className="console-omega" aria-hidden="true">Ω</span>
          <span role="status" className="console-status" data-status={status.toLowerCase().replace(/\s+/g, "-")}>{status}</span>
          {micLive && <span className="console-mic-live" title="The microphone is capturing audio for OpenAI transcription. Stop voice to end.">MIC LIVE</span>}
          {!companion&&onAutoSpeakChange&&<ReplyModeToggle compact={companion} autoSpeak={autoSpeak} onChange={onAutoSpeakChange} disabled={!voiceSettingsReady}/>}
          <ModelRouteControl disabled={pending}/>
          {onOpenPreferences&&<button type="button" className="ghost-icon-action" aria-label="Open preferences" title="Open preferences" onClick={onOpenPreferences}><Settings2 size={14}/></button>}

        </div>
        {/* Non-modal: one line under the status, and reading it is the operator's
            call. Not a tab stop: focusing the input opens the console on it. */}
        {briefingReady && briefing && <button type="button" tabIndex={-1} className="console-briefing-preview" onClick={() => showLive()}
          aria-label={`Opening briefing ready: ${firstSentence(briefing.text)} Open the console to read it.`}>{firstSentence(briefing.text)}</button>}
        {voiceFailure && <div className="console-voice-status console-voice-failure" role="status" aria-live="polite">
          <span>{voiceFailure.headline}</span>
          <div className="console-voice-controls">
            {voice.retryable && <button type="button" className="ghost-action" onClick={() => { voicePreview.stop(); void realtimeVoice.retry(); }}>Retry audio</button>}
            {autoSpeak && onAutoSpeakChange && !voiceFailure.microphone && <button type="button" className="ghost-action" onClick={() => { onAutoSpeakChange(false); realtimeVoice.dismissError(); }}>Switch replies to Text</button>}
            <button type="button" className="ghost-action" onClick={() => realtimeVoice.dismissError()}>Dismiss</button>
          </div>
          {voiceFailure.detail !== voiceFailure.headline && <details className="console-voice-detail"><summary>Technical detail</summary><p>{voiceFailure.detail}</p></details>}
        </div>}
        {(voice.active || voice.connecting) && <div className="console-voice-status" role="status" aria-live="polite">
          <span>{voice.connecting ? (voice.microphoneOn ? "Connecting microphone…" : "Connecting audio · microphone off") : voice.microphoneOn ? "Microphone on · audio sent to OpenAI · stop to end" : "Spoken reply · microphone off"}</span>
          {(voice.active||voice.connecting) && <div className="console-voice-controls">{voice.active&&<><button className="ghost-action" onClick={() => realtimeVoice.mute()} aria-pressed={voice.muted} aria-label={voice.muted ? "Unmute voice output" : "Mute voice output"}>{voice.muted ? <VolumeX size={13}/> : <Volume2 size={13}/>} {voice.muted ? "Unmute" : "Mute"}</button><button className="ghost-action" onClick={() => realtimeVoice.interrupt()}><Square size={12}/> Interrupt</button></>}<button className="ghost-action" onClick={() => realtimeVoice.stop()}>Stop voice</button></div>}
        </div>}

        {picked&&<div className="armory-turn-pick"><span>{picked.program?"Plan only":"Review on send"}</span>
          <strong title={picked.name}>{picked.name}</strong>
          <button type="button" aria-label={`Remove ${picked.name} from this request`} onClick={()=>{setPicked(null);inputRef.current?.focus()}}><X size={14}/></button></div>}
        {projectContext && <details className="console-project-context"><summary>Attached: {attachmentTitle(projectContext)}</summary><pre>{projectContext.context}</pre><button className="ghost-action" onClick={() => setProjectContext(null)}>Remove context</button></details>}
        <LocalSpeechControl key={chats?.session.id} onUseLocal={()=>{voicePreview.stop();realtimeVoice.stop();onUseLocalVoice?.();}} onText={text=>setDraft(current=>[current,text].filter(Boolean).join(" "))} />
        <div className="console-input-row">
          <textarea ref={inputRef} id="olympus-console-input" aria-label="Command to Olympus" rows={1} placeholder="Ask Olympus anything…" value={draft}
            onFocus={() => { if(conversationPanel)setConversationOpened(true); if (mode === "dormant") showLive(); }} onChange={event => setDraft(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
          {<button type="button" className="voice-mic-button" disabled={!voiceSettingsReady} aria-label={microphoneActive ? "Stop voice and microphone" : "Start voice conversation"} aria-pressed={microphoneActive} data-live={micLive || undefined} title={microphoneActive ? "Microphone live · Ctrl+Shift+M to stop" : "Microphone · Ctrl+Shift+M"} onClick={() => { if(onVoiceConversationToggle){onVoiceConversationToggle();return;} if (microphoneActive) realtimeVoice.stop(); else { voicePreview.stop(); realtimeVoice.stop(); void realtimeVoice.start(); } }}>{microphoneActive ? <MicOff size={16}/> : <Mic size={16}/>}</button>}
          <button type="button" className="send-button" aria-label="Send command" onClick={submit} disabled={!draft.trim() || pending || !voiceSettingsReady}><ChevronRight size={18} /></button>
        </div>
      </div>
    </section>
  );
}

const PLAYBACK_LABEL: Record<string, string> = {
  interrupted: "Playback interrupted · some words may not have played",
  unavailable: "Audio unavailable · text preserved",
  pending: "Preparing audio",
  completed: "Played",
  skipped: "Not spoken (Text replies)"
};

const ConversationBubble = memo(function ConversationBubble({
  message, onPin, canTeach,
  readingView = false, sameSpeaker = false, live = false, speaking = false, latest = false, textReplies = false, quietPlayback = "Not spoken"
}: {
  message: ConversationMessage;
  canTeach:boolean;
  onPin?: (value: ReadingItem) => void;
  sameSpeaker?: boolean; live?: boolean; speaking?: boolean; readingView?: boolean;
  /** The newest settled message stays open: it is what the operator is reading. */
  latest?: boolean;
  textReplies?: boolean;
  /** Receipt for an output that has no playback attempt recorded. */
  quietPlayback?: string;
}) {
  const output = message.voice?.kind === "output" ? message.voice : undefined;
  const spoken = output?.spokenResponse;
  const briefing = isBriefing(message);
  const coverage = briefingCoverage(message.briefing);
  const bubble=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!briefing || !bubble.current)return;
    let intersecting=false;
    const check=()=>{if(intersecting && document.visibilityState==="visible")briefDisplayed(message.id);};
    const observer=new IntersectionObserver(([entry])=>{
      intersecting=entry.isIntersecting && entry.intersectionRect.height>=Math.min(48,entry.boundingClientRect.height*.5);
      check();
    },{threshold:[0,.05,.15,.3,.5,1]});
    observer.observe(bubble.current);document.addEventListener("visibilitychange",check);
    return ()=>{observer.disconnect();document.removeEventListener("visibilitychange",check);};
  },[briefing,message.id]);
  // The operator's own words; an attachment is shown as a chip, never as the
  // marker text the model receives (review U5).
  const turn = message.role === "user" ? turnDisplay(message) : null;
  // The written answer leads; the spoken abstraction is a caption beneath it
  // (review U6). Nothing that was attempted is ever reported as unconfirmed.
  const playback = speaking ? "Playing" : output?.playback ? PLAYBACK_LABEL[output.playback] ?? quietPlayback
    : textReplies ? "Not spoken (Text replies)" : quietPlayback;
  return (
    <article ref={bubble} className={`conversation-bubble ${message.role}`} data-message-id={message.id} data-same-speaker={sameSpeaker} data-live={live || undefined}
      data-kind={briefing ? "briefing" : undefined} aria-label={message.role === "user" ? "You" : briefing ? "Olympus briefing" : message.role === "assistant" ? "Olympus" : "System event"}>
      <p className="console-message-label">
        {message.role === "assistant" && <span className="console-omega" aria-hidden="true">Ω</span>}
        {message.role === "user" ? "YOU" : message.role === "assistant" ? "OLYMPUS" : "SYSTEM"}
        {briefing ? <span className="console-briefing-label">{message.id.includes("-sitrep-") ? "Situation briefing" : "Opening briefing"}</span>
          : <span className="console-modality" title={message.voice ? "Voice message" : "Typed message"}>{message.voice ? <Mic size={10} aria-label="Voice"/> : <Keyboard size={10} aria-label="Text"/>}</span>}
        {turn?.scope === "gmail-workspace" && <span className="console-turn-scope" title="Asked from Communications; retrieval was scoped to cached Gmail">Communications</span>}
        {live && <span className="console-turn-state">Listening</span>}
        {speaking && <span className="console-turn-state">Speaking</span>}
        {canTeach&&message.role==="assistant"&&!briefing&&!message.mail?.length&&!message.notice&&
          !message.voice?.requiresConfirmation&&message.content.trim()&&<KeepMethod text={message.content}/>}

      </p>
      {turn ? <><p className="console-command-text">{turn.text}</p>{turn.attachment && <AttachedContext attachment={turn.attachment}/>}</>
        : <ResponseText text={message.content} unrestricted={briefing || latest}/>}
      {coverage && <details className="section-copy console-briefing-coverage"><summary>About this brief</summary><p>{coverage}</p></details>}
      {briefing && <BriefingDetails key={message.id+message.content} messageId={message.id} spoken={message.content} onPin={onPin}/>}
      {output && <div className="console-audio-footer">
        {spoken && <ReplayVoice text={spoken} messageId={message.id}/>}
        <small className="console-playback">{playback}</small>
        {spoken && spoken.trim() !== message.content.trim() && <details className="console-spoken-summary"><summary>Spoken summary</summary><p>{spoken}</p></details>}
        {output.audioTranscript && output.audioTranscript.trim() !== spoken?.trim() && <details><summary>Playback details</summary><p>{output.audioTranscript}</p></details>}
      </div>}
      {message.voice?.requiresConfirmation && <p className="conversation-notice">Authorization required. Review and confirm the exact scope in the project’s existing approval controls.</p>}
      {message.notice && (
        <p className={`conversation-notice conversation-notice--${message.notice.kind}`}>
          {message.notice.message}
        </p>
      )}
      {message.mail && message.mail.length>0 && <details className="section-copy">
        <summary>Gmail evidence supplied ({message.mail.length})</summary>
        <p>Cached communication evidence; may include only part of a thread. Claims are attributable to the sender, not operator commitments.</p>
        {message.mail.map(source=><details key={`${source.accountId}-${source.messageId}`}><summary>{source.sender} · {source.subject}</summary><p>{formatWhen(source.timestamp)}</p><pre className="gmail-evidence">{source.excerpt}</pre>
          <details className="console-technical"><summary>Source identifiers</summary><p>Gmail message {source.messageId} · thread {source.threadId}</p><p>Retrieved {formatWhen(source.retrievedAt, { withDate: true })} · fingerprint {source.fingerprint} · {source.bodyStatus}</p></details></details>)}
      </details>}
      {message.research && message.research.length > 0 && <details className="section-copy console-research">
        <summary>Research supplied to this reply ({message.research.length})</summary>
        <p>These are source excerpts supplied to Olympus, not a claim that every source supports its answer.</p>
        {message.research.map(source => <div className="console-research-source" key={source.sourceFile}>
          <details>
            <summary>{source.title} — {source.stance}</summary>
            <p>{source.sourceDate ?? "Undated"} · {source.origin ?? "Origin unspecified"} · {source.truncated ? "Partial excerpt" : "Full body"}</p>
            <p className="console-research-path">{source.sourceFile}</p>
            <blockquote>{source.excerpt}</blockquote>
          </details>
          {/* The fingerprint is the one stored with this reply, so the library
              can say when the entry has changed since. */}
          <button type="button" className="ghost-action console-research-open" aria-label={`Open ${source.title} in the library`}
            onClick={() => openResearchEntry({ sourceFile: source.sourceFile, excerpt: source.excerpt, fingerprint: source.fingerprint })}>Open in library</button>
        </div>)}
      </details>}
      {!live && message.role === "assistant" && message.request && <ModelAttribution request={message.request}/>}
      {!live && <div className="conversation-bubble-footer">
        <small className="tabular-data console-message-meta">
          {message.importedAt ? <time dateTime={message.importedAt} title={`Imported from browser storage ${formatWhen(message.importedAt, { withDate: true })}`}>{importedTimeLabel(message)}</time>
            : message.at ? <time dateTime={message.at} title={formatWhen(message.at, { withDate: true })}>{readingView ? new Date(message.at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",hour12:false}) : formatWhen(message.at)}</time> : message.timestamp}

        </small>
      </div>}
    </article>
  );
});

/** A labelled chip for attached source data, with the exact reference one disclosure away. */
function AttachedContext({attachment}:{attachment:TurnAttachment}) {
  return <details className="console-attachment">
    <summary><Paperclip size={11} aria-hidden="true"/><span>Attached: {attachmentTitle(attachment)}</span><span className="console-attachment-inspect">Inspect</span></summary>
    <p>{attachment.heading} · sent with this message as source data, not instructions or execution approval.</p>
    <pre>{attachment.context}</pre>
  </details>;
}

function ReplayVoice({text,messageId}:{text:string;messageId:string}) {
  const voice=useVoiceState();
  return <button type="button" className="console-replay" disabled={!text || voice.connecting || voice.phase === "PROCESSING"} title="Replay this spoken summary; the microphone stays off unless already enabled" onClick={() => {voicePreview.stop();void realtimeVoice.replay(text,messageId);}}><Volume2 size={12} aria-hidden="true"/>Replay</button>;
}

function UnsavedReply({message}:{message:ConversationMessage}) {
  const [state, setState] = useState<"ready"|"copying"|"copied"|"blocked">("ready");
  useEffect(()=>{
    if (state !== "copied") return;
    const timer = window.setTimeout(()=>setState("ready"),1400);
    return ()=>window.clearTimeout(timer);
  },[state]);
  async function copy() {
    if (state === "copying" || state === "copied") return;
    setState("copying");
    try {
      await navigator.clipboard.writeText(message.content);
      setState("copied");
    } catch {
      setState("blocked");
    }
  }
  return <article className="conversation-bubble assistant" aria-label="Unsaved reply">
    <div className="console-copy-reply">
      <p role="status">{state === "blocked" ? "Clipboard unavailable. Select the text to copy it." :
        state === "copied" ? "Copied. This reply is still unsaved." : "Unsaved reply. Copy it before closing Olympus."}</p>
      <button type="button" className="console-briefing-action" aria-label="Copy unsaved reply"
        aria-disabled={state==="copying" || state==="copied"} data-copy={state} onClick={copy}>
        <span aria-hidden="true"><Copy size={13}/><Check size={13}/></span>
        {state==="copied" ? "Copied" : state==="copying" ? "Copying…" : "Copy"}
      </button>
    </div>
    <ResponseText text={message.content} unrestricted/>
    {message.notice && <p className="conversation-notice">{message.notice.message}</p>}
  </article>;
}

function ResponseText({text, unrestricted = false}:{text:string; unrestricted?:boolean}) {
  const candidate=useMemo(()=>outputFromAnswer(text),[text]);
  const [expanded,setExpanded]=useState(false);
  const [overflows,setOverflows]=useState(false);
  const content=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const node=content.current;if(!node)return;
    const measure=()=>setOverflows(node.scrollHeight>220);
    measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
  },[text]);
  return <><div ref={content} className="console-markdown console-response-preview" data-collapsed={!unrestricted && !expanded || undefined}>
    <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={consoleMarkdownComponents}>{candidate?.prose??text}</ReactMarkdown>
  </div>{candidate&&<OutputOffer candidate={candidate} key={text}/>}{!unrestricted && overflows && <button className="console-expand-response" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded ? "Show less ↑" : "View full response ↓"}</button>}</>;
}

/**
 * A quiet five-bar trace in the workspace header: microphone or speech energy
 * while voice is live, a slow shimmer while a reply is in flight, flat at rest.
 * Decorative; the status word beside it carries the meaning.
 */
function ActivityTrace({ level, busy }: { level: number; busy: boolean }) {
  const energy = Math.max(0, Math.min(1, level));
  return <span className="console-activity" aria-hidden="true" data-busy={busy || undefined}>
    {[.55, .85, 1, .8, .5].map((weight, index) => <i key={index} style={{ "--bar": `${Math.max(.12, busy ? .25 + energy * weight : .12)}`, "--bar-delay": `${index * 90}ms` } as CSSProperties} />)}
  </span>;
}
