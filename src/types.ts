import type { VoicePreferences } from "./services/voicePreferences";
export type ToolStatus = "ready" | "planned" | "draft";
export type ToolCategory = "Media" | "Research" | "Workflow";

export interface ToolDefinition {
  id: string;
  name: string;
  category: ToolCategory;
  status: ToolStatus;
  description: string;
  primaryAction: string;
  enabled: boolean;
}

export interface QuickApp {
  id: string;
  name: string;
  category: "Music" | "Chat" | "Browser" | "Video";
  launchUri: string;
}

export type PantheonCategory =
  | "agent-systems"
  | "project-origination"
  | "research-references"
  | "media-capture"
  | "procedures-playbooks"
  | "general-reference";

export type PantheonFreshness = "recent" | "watch" | "dated" | "stale" | "undated";

export interface ResearchRecord {
  id: string;
  title: string;
  sourceType: "book" | "article" | "transcript" | "note" | "manual" | "guide" | "paper" | "talk";
  createdAt: string;
  sourceDate: string;
  tags: string[];
  summary: string;
  content: string;
  category: PantheonCategory;
  categoryReason: string;
  themes: string[];
  wordCount: number;
  estReadMinutes: number;
  freshness: PantheonFreshness;
  /** Carried straight from the note's frontmatter — see `hooks/usePantheon`. */
  stance?: string;
  whyKept?: string;
  origin?: string;
}

export interface ResearchExcerpt {
  title: string;
  sourceFile: string;
  sourceDate: string | null;
  stance: string;
  origin: string | null;
  excerpt: string;
  truncated: boolean;
  fingerprint: string;
}

export interface ConversationMessage {
  briefing?:import("./services/briefingSynthesis").BriefingOrigin;
  delivery?:import("./services/briefProjectWindow").DisplayPlan;
  feedback?: import("./services/conversationFeedback").FeedbackContext | null;
  mail?: import("./services/gmail").MailExcerpt[];
  request?: import("./services/modelRouting").ModelRequest;
  voice?: import("./services/voiceContract").VoiceMessageMetadata;
  research?: ResearchExcerpt[];
  id: string;
  role: "system" | "assistant" | "user";
  content: string;
  /** Local `HH:MM` when the message was created. Kept for older records. */
  timestamp: string;
  /**
   * ISO 8601 time. Set on creation; on desktop, loaded messages carry the
   * row's stored time, so older records have a date too.
   */
  at?: string;
  /**
   * When the desktop imported this row from browser `localStorage`. Such rows
   * have no `at`: the only date stored for them is the import moment, and it
   * must not read as when the message was written.
   */
  importedAt?: string;
  /** App-composed rather than a conversational turn. See `conversationHistory`. */
  kind?: "briefing";
  /**
   * How the turn ended, when it ended in a way the operator needs to know about.
   *
   * Deliberately a sibling of `content` rather than appended text: the notice is
   * app-level, and folding it into `content` would make it indistinguishable
   * from something the assistant said. Optional and absent on ordinary turns —
   * and on every message loaded from SQLite, since it describes a moment rather
   * than the message.
   */
  notice?: {
    kind: "refusal" | "truncated";
    message: string;
  };
  /**
   * Source data the operator attached to this turn. Stored beside `content`,
   * which holds only their own words; `turnAttachment` composes the text the
   * model is sent. Absent on older rows, which folded it into `content`.
   */
  attachment?: TurnAttachment;
  /** The mode that scoped this turn's retrieval. */
  scope?: TurnScope;
}

export type TurnScope = "gmail-workspace";

export interface TurnAttachment {
  /** Assessment context is limited to this stable project identity. */
  projectId?: string;
  kind: "gmail-thread" | "project-snapshot";
  /** Operator-facing name: "Gmail thread · <subject>", or the project. */
  label: string;
  /** The heading the model reads above `context`. */
  heading: string;
  /** Sent verbatim: a `[Gmail thread: <id>]` reference or a board snapshot. */
  context: string;
}

/** What a send carries besides the operator's words. */
export interface RequestedSkill { id:string; revision:number }
export interface TurnContext {
  /** Ephemeral review selection. Never part of chat history. */
  requestedSkill?: RequestedSkill;
  attachment?: TurnAttachment;
  scope?: TurnScope;
}

/**
 * `unclassified` is the absence of a declaration, not a decision. It is never
 * written into a note — `scaffold` is what the operator picks when they mean
 * "this is a stub". Keeping them distinct is what stops an unclassified project
 * from being collapsed out of sight as though someone had judged it.
 */
export type ProjectStatus = "active" | "watching" | "scaffold" | "archived" | "unclassified";

/** Whether a vault note said so, or nothing did. */
export type ProjectStatusSource = "declared" | "inferred";

/** One commit inside the day arc's window. */
export interface RecentCommit {
  oid?:string;
  /** ISO 8601 committer date. */
  at: string;
  subject: string;
}

export interface LinkedWorktree {
  path: string;
  branch: string;
  head: string;
  /** ISO 8601, or null when the linked worktree has no commits. */
  lastCommitAt: string | null;
  changedFiles: number;
}

export interface SessionBoundary {
  currentSessionStartedAt: string;
  previousSessionStartedAt: string | null;
}

export interface TrackedProject {
  id: string;
  name: string;
  /** Empty when the note has no matching folder under the projects root. */
  path: string;
  status: ProjectStatus;
  statusSource: ProjectStatusSource;
  promoted: string | null;
  branch: string;
  lastCommit: string;
  /** ISO 8601, or null for a folder with no commits. */
  lastCommitAt: string | null;
  repoState: "git-active" | "git-pending" | "folder-only" | "no-repo";
  /** Commits in the last 24 hours, newest first. Empty for a folder with none. */
  recentCommits: RecentCommit[];
  /** Commits across all refs since the previous persisted Olympus launch. */
  sinceSessionCommits: RecentCommit[];
  /** Non-primary worktrees, including delegated agent branches. */
  linkedWorktrees: LinkedWorktree[];
  summary: string;
  /** The current, reviewable purpose declared in the project's vault note. */
  vision: string;
  /** YYYY-MM-DD, or null when the vision has never been deliberately reviewed. */
  visionReviewedAt: string | null;
  /** The operator's own words, or empty. Never generated. */
  nextStep: string;
  notePath: string | null;
  warnings: string[];
}

/// The vault root is owned by Rust (`commands::get_vault_path`) so the app has
/// a single source of truth for where the vault lives. It is deliberately not
/// a setting.
export interface OlympusSettings extends VoicePreferences {
  projectsRootPath: string;
}

export interface OlympusState {
  version: number;
  tools: ToolDefinition[];
  quickApps: QuickApp[];
  projects: TrackedProject[];
  conversation: ConversationMessage[];
  settings: OlympusSettings;
}
