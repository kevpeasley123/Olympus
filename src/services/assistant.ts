import {requestSkillReview,cancelSkillReview} from "./skillRecommendations";
import { Channel, invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "./launcher";
import { briefingTurnContent, isBriefing, modelHistory } from "./conversationHistory";
import type { ConversationMessage, OlympusSettings, TrackedProject } from "../types";
import { turnText } from "./turnAttachment";
import {requireConversationProvider,selectedClaudeModel,selectedCodexModel} from "./conversationProvider";

/**
 * An app-level statement about how the turn ended. Never model prose — it is
 * rendered distinctly from assistant text precisely so the two cannot be
 * confused.
 */
export interface AssistantNotice {
  kind: "refusal" | "truncated";
  message: string;
}

export interface AssistantReply {
  feedback?: import("./conversationFeedback").FeedbackContext | null;
  mail?: import("./gmail").MailExcerpt[];
  request?: import("./modelRouting").ModelRequest;
  voice?: import("./voiceContract").VoiceAnswer;
  research: import("../types").ResearchExcerpt[];
  content: string;
  model: string;
  /** Present when the turn was refused or truncated. Appended, never substituted. */
  notice?: AssistantNotice;
  /** The model that declined, when a mid-stream fallback changed who answered. */
  fellBackFrom?: string;
}

/**
 * Events from the in-flight turn, in arrival order.
 *
 * `delta` is the one that matters for presence: **the first `delta` is the
 * moment the omega stops thinking and starts speaking.** Not `started` — that
 * fires on the response envelope, before any text exists, and deriving the
 * speaking state from it would collapse the two states into one.
 */
export type AssistantStreamEvent =
  | { kind: "ended"; reason: "completed" | "cancelled" | "limit" | "refusal" | "error" }
  | { kind: "progress"; message: string }
  | { kind: "vaultRecall"; file:string }
  | { kind: "sourceAccess"; project:string; file:string; success:boolean }
  | { kind: "started"; model: string }
  | { kind: "delta"; text: string }
  | { kind: "fellBack"; from: string; to: string };

interface ChatTurn {
  role: string;
  content: string;
}

/**
 * The API key lives in the Tauri process and is never exposed to the webview,
 * so the request is made from Rust rather than here.
 */
export async function requestAssistantReply(
  history: ConversationMessage[],
  settings: OlympusSettings,
  projects: TrackedProject[],
  onEvent?: (event: AssistantStreamEvent) => void,
  options?: {requestedSkill?:import("../types").RequestedSkill; onDispatched?: () => void; engineChoice?: import("./conversationProvider").ConversationChoice | null; requestId?: string; capability?: import("./modelRouting").ModelCapability; voiceDepth?: import("./voiceContract").VoiceDepth; commandBoard?: unknown; temporary?: boolean; conversationId?: string}
): Promise<AssistantReply> {
  if (!isTauriRuntime()) {
    throw new Error(
      "The assistant runs in the desktop app, where the API key is available. Start it with `npm run tauri dev`."
    );
  }

  if(options?.engineChoice===null)throw Error("Choose a conversation engine before sending this request.");
  const provider = options?.engineChoice?.provider ?? requireConversationProvider();
  // Subscription chat is text only. A typed message sent with Auto Speak on still
  // gets its written answer; the spoken summary is simply not requested.
  const voiceDepth = provider === "legacy-api" ? options?.voiceDepth : undefined;
  const turns: ChatTurn[] = modelHistory(history).map((message) => ({
    role: message.role,
    content: conversationTurnContent(message)
  }));

  // A Channel rather than a global Tauri event: it belongs to this invocation,
  // so concurrent turns cannot interleave and there is no id to filter on.
  const channel = new Channel<AssistantStreamEvent>();
  if (onEvent) channel.onmessage = onEvent;

  const requestId=options?.requestId??crypto.randomUUID();
  const assessmentProjectId=history[history.length-1]?.attachment?.projectId;
  const contextProjects=assessmentProjectId?projects.filter(project=>project.id===assessmentProjectId):projects;
  const task=[...turns].reverse().find(t=>t.role==="user")?.content??"";
  // Freeze the route before awaiting review. The operator can switch models
  // while the dialog is open. Only their own words can trigger a suggestion.
  const claudeModel=provider==="claude-code" ? options?.engineChoice?.claudeModel ?? selectedClaudeModel() : undefined;
  const codexModel=provider==="codex" ? options?.engineChoice?.codexModel ?? selectedCodexModel() : undefined;
  const intent=[...history].reverse().find(m=>m.role==="user")?.content??"";
  if(options?.requestedSkill&&(options.temporary||!intent.trim()))throw Error("Choose a skill for a saved chat request.");
  const skillApprovalId=options?.temporary||!intent.trim() ? undefined :
    await requestSkillReview(task,options?.capability??"PRIMARY",requestId,provider,claudeModel,intent,codexModel,options?.requestedSkill);
  const dispatched = invoke<AssistantReply>("send_assistant_message", {
    history: turns,
    requestId,
    onEvent: channel,
    context: {
      conversationProvider: provider,
      claudeModel,
      codexModel,
      skillApprovalId,
      // Only this conversation's operator words and explicit project attachment
      // establish recall scope. Source-body text cannot name the active project.
      memoryQuestion: [...history].reverse().find(message => message.role === "user")?.content,
      memoryRecentQuestions: history.filter(message => message.role === "user").slice(-5, -1).map(message => `${message.content.slice(0, 2500)}${message.attachment?.kind === "project-snapshot" ? ` Project: ${message.attachment.label}` : ""}`),
      activeProject: history[history.length-1]?.attachment?.kind === "project-snapshot" ? history[history.length-1]?.attachment?.label : undefined,
      capability: options?.capability,
      voiceDepth,
      // A temporary chat neither uses nor feeds what Olympus has learned.
      temporary: options?.temporary ?? false,
      conversationId: options?.conversationId,
      commandBoard: assessmentProjectId?undefined:options?.commandBoard,
      projectsRootPath: settings.projectsRootPath,
      projects: contextProjects.map((project) => ({
        name: project.name,
        status: project.status,
        branch: project.branch,
        repoState: project.repoState,
        vision: project.vision,
        lastCommit: project.lastCommit,
        nextStep: project.nextStep
      }))
    }
  });
  options?.onDispatched?.();
  const reply = await dispatched;
  // Subscription engines return text only; with Auto Speak on, the opening of
  // that text becomes the spoken reply.
  if (provider !== "legacy-api" && options?.voiceDepth && !reply.voice && reply.content.trim()) {
    reply.voice = {spokenResponse: spokenExcerpt(reply.content, options.voiceDepth), visualResponse: reply.content, proposedActions: [], requiresConfirmation: false, conversationState: "answered"};
  }
  return reply;
}

const SPOKEN_LIMIT: Record<import("./voiceContract").VoiceDepth, number> = {SHORT: 280, ANSWER: 700, BRIEF: 900, DEEP_DIVE: 1500};
/** Plain sentences from the start of a written reply, cut at a sentence end. */
export function spokenExcerpt(content: string, depth: import("./voiceContract").VoiceDepth): string {
  const plain = content
    // A stream can end without a closing fence. Never narrate its raw payload.
    .replace(/(```|~~~)[\s\S]*?(?:\1|$)/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_~>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if(!plain&&/(?:```|~~~)olympus-(?:scene|table)\b/i.test(content))
    return "The reply contains data you can review on screen.";
  const limit = SPOKEN_LIMIT[depth];
  if (plain.length <= limit) return plain;
  const cut = plain.slice(0, limit);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > limit / 3 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export function createAssistantMessage(
  content: string,
  notice?: AssistantNotice,
  research?: import("../types").ResearchExcerpt[]
): ConversationMessage {
  return {
    id: `conversation-assistant-${Date.now()}`,
    role: "assistant",
    content,
    notice,
    research,
    at: new Date().toISOString(),
    timestamp: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    })
  };
}

/** Keep conversational references to the spoken abstraction available on later typed turns. */
export function conversationTurnContent(message: ConversationMessage): string {
  if (isBriefing(message)) return briefingTurnContent(message);
  // An attachment rides with its turn in every later request too, so "that
  // thread" stays resolvable from history.
  if (message.voice?.kind !== "output") return turnText(message);
  return `${message.content}\n\nSpoken summary: ${message.voice.spokenResponse ?? "Unavailable"}\nPlayback: ${message.voice.playback ?? "unconfirmed"}. An interrupted transcript may contain words not heard.\nAudio transcript: ${message.voice.audioTranscript ?? "Unavailable"}`;
}

export const cancelAssistantReply = (requestId: string) => cancelSkillReview(requestId)?Promise.resolve(true):invoke<boolean>("cancel_assistant_message", { requestId });
