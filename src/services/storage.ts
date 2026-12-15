
import { normalizeVoicePreferences, readVoicePreferences } from "./voicePreferences";
import { invoke } from "@tauri-apps/api/core";
import { desktopInitialState, isSeedMessage, seedState } from "../data/seed";
import { isTauriRuntime } from "./launcher";
import type { ConversationMessage, OlympusState, ProjectStatus, TrackedProject } from "../types";

const STORAGE_KEY = "olympus:v8";
const LEGACY_KEYS = [
  "olympus:v1",
  "olympus:v2",
  "olympus:v3",
  "olympus:v4",
  "olympus:v5",
  "olympus:v6",
  "olympus:v7"
];

interface PersistedToolState {
  toolId: string;
  enabled: boolean;
}

interface PersistedState {
  settings: Record<string, string>;
  toolStates: PersistedToolState[];
  /** The chat reopened at launch, if one was used in the last half hour. */
  conversationId: string | null;
  conversation: ConversationMessage[];
  hasConversations: boolean;
}

/** Stored state plus the chat it opens on; `null` means a new chat. */
export interface LoadedSession {
  state: OlympusState;
  conversationId: string | null;
  needsProjectsRoot?: boolean;
}

/**
 * The state to render before `loadState` resolves. Desktop starts empty —
 * no example projects, no example conversation — so nothing fictional is on
 * screen while SQLite and the scan are pending. The browser preview keeps the
 * seed as its labelled demo data.
 */
export function initialDashboardState(): OlympusState {
  return isTauriRuntime() ? desktopInitialState : seedState;
}

/**
 * Desktop builds persist to SQLite in the Tauri app data directory; the browser
 * dev server keeps using localStorage. Each runtime has exactly one source of
 * truth, so the two never have to be reconciled.
 *
 * On desktop a database read failure is thrown, not papered over: falling back
 * to seed state would let the next preference save overwrite the real settings.
 */
export async function loadSession(): Promise<LoadedSession> {
  if (!isTauriRuntime()) {
    return { state: readLocalState(), conversationId: null };
  }

  // Only retry the read. Importing browser data and starting a session can
  // both write, so never wrap the whole bootstrap in a retry loop.
  const persisted = await invoke<PersistedState>("load_persisted_state").catch(async () => {
    await new Promise(resolve => window.setTimeout(resolve, 250));
    return invoke<PersistedState>("load_persisted_state");
  });

  if (isEmptyPersistedState(persisted) && hasLocalPayload()) {
    // A browser-era payload carries the seed fixtures merged in; they must not
    // be imported into the real history.
    const local = withoutDemoData(readLocalState());
    return migrateLocalState(local);
  }

  clearLegacyState();
  return { state: applyPersistedState(persisted), conversationId: persisted.conversationId,
    needsProjectsRoot: persisted.settings.projectsRootPath == null };
}

export async function loadState(): Promise<OlympusState> {
  return (await loadSession()).state;
}

/**
 * Writes the small, bounded slice of state worth keeping: settings and tool
 * toggles. Conversation is deliberately excluded — it is appended at the point
 * a message is sent so history never gets rewritten on unrelated updates.
 */
export type Preferences = Pick<OlympusState, "settings" | "tools">;
export async function persistPreferences(state: OlympusState, previous?: Preferences, seedRoot = false): Promise<void> {
  if (!isTauriRuntime()) {
    writeLocalState(state);
    return;
  }

  try {
    const settings: Record<string,string> = {};
    if (seedRoot || previous?.settings.projectsRootPath !== state.settings.projectsRootPath)
      settings.projectsRootPath = state.settings.projectsRootPath;
    const voice = JSON.stringify(normalizeVoicePreferences(state.settings));
    if (!previous || voice !== JSON.stringify(normalizeVoicePreferences(previous.settings)))
      settings.voicePreferences = voice;
    if (Object.keys(settings).length) await invoke("save_settings", { settings });
    if (state.tools !== previous?.tools) await invoke("save_tool_states", {
      states: state.tools.map((tool) => ({ toolId: tool.id, enabled: tool.enabled }))
    });
  } catch (error) {
    console.warn("[Olympus] Could not save preferences to the local database.", error);
  }
}

export async function appendConversationMessages(
  conversationId: string,
  messages: ConversationMessage[],
  options: { imported?: boolean } = {}
): Promise<boolean> {
  if (messages.length === 0 || !isTauriRuntime()) return false;

  try {
    await invoke("append_conversation_messages", { conversationId, messages, imported: options.imported ?? false });
    return true;
  } catch (error) {
    console.warn("[Olympus] Could not append conversation history.", error);
    return false;
  }
}

function applyPersistedState(persisted: PersistedState): OlympusState {
  const toolStates = new Map(persisted.toolStates.map((state) => [state.toolId, state.enabled]));

  return {
    ...desktopInitialState,
    settings: {
      ...readVoicePreferences(persisted.settings.voicePreferences),
      projectsRootPath: persisted.settings.projectsRootPath ?? seedState.settings.projectsRootPath
    },
    tools: seedState.tools.map((tool) =>
      toolStates.has(tool.id) ? { ...tool, enabled: toolStates.get(tool.id)! } : tool
    ),
    // Stored history is kept as it is; only the seed fixture, if an earlier
    // localStorage import carried it in, is dropped. An empty history stays empty.
    conversation: persisted.conversation.filter((message) => !isSeedMessage(message)),
    version: seedState.version
  };
}

/** Desktop projects come only from a scan; a stored copy is never shown as current. */
function withoutDemoData(state: OlympusState): OlympusState {
  return {
    ...state,
    projects: [],
    conversation: state.conversation.filter((message) => !isSeedMessage(message))
  };
}

function isEmptyPersistedState(persisted: PersistedState): boolean {
  return (
    Object.keys(persisted.settings).length === 0 &&
    persisted.toolStates.length === 0 &&
    !persisted.hasConversations
  );
}

function hasLocalPayload(): boolean {
  return window.localStorage.getItem(STORAGE_KEY) !== null;
}

/**
 * One-time import so an existing localStorage install keeps its history.
 *
 * The rows are marked as imported, and this session shows them the way every
 * later load will: with the import time and no message date, since the only
 * date the database can give them is the moment of this import.
 */
async function migrateLocalState(local: OlympusState): Promise<LoadedSession> {
  console.info("[Olympus] Importing existing localStorage state into the local database.");
  await persistPreferences(local);
  const conversationId = crypto.randomUUID();
  const imported = await appendConversationMessages(conversationId, local.conversation, { imported: true });
  clearLegacyState();
  if (!imported) return { state: local, conversationId: null };
  const importedAt = new Date().toISOString();
  return {
    state: {
      ...local,
      conversation: local.conversation.map(({ at: _at, ...message }) => ({ ...message, importedAt }))
    },
    conversationId
  };
}

function readLocalState(): OlympusState {
  const stored = window.localStorage.getItem(STORAGE_KEY);

  if (!stored) {
    clearLegacyState();
    return seedState;
  }

  try {
    const parsed = JSON.parse(stored) as Partial<OlympusState> & { research?: unknown[] };

    if (Array.isArray(parsed.research) && parsed.research.length > 0) {
      console.warn(
        "[pantheon] Found legacy research entries in localStorage. These are no longer used; the vault is now the source of truth. Migrate any custom entries by re-creating them via Add Entry."
      );
    }

    const merged: OlympusState = {
      ...seedState,
      ...parsed,
      tools: mergeById(seedState.tools, parsed.tools ?? []),
      quickApps: mergeKnownIds(seedState.quickApps, parsed.quickApps ?? []),
      projects: mergeById(seedState.projects, parsed.projects ?? []).map(normalizeProject),
      conversation: mergeById(seedState.conversation, parsed.conversation ?? []),
      settings: parsed.settings
        ? { ...seedState.settings, ...parsed.settings, ...normalizeVoicePreferences(parsed.settings) }
        : seedState.settings,
      version: seedState.version
    };

    clearLegacyState();
    return merged;
  } catch {
    clearLegacyState();
    return seedState;
  }
}

/**
 * Fills fields a payload written before project tiering existed does not have.
 *
 * `mergeById` spreads stored over seed, so a stored project whose id is not in
 * the seed contributes every field itself — and an older one has no `status`
 * this code recognises. TypeScript cannot catch that: the value came out of
 * `JSON.parse`. An unrecognised status becomes `unclassified`, which is the
 * honest reading of "nothing here declared one".
 */
function normalizeProject(project: TrackedProject): TrackedProject {
  const known: ProjectStatus[] = ["active", "watching", "scaffold", "archived", "unclassified"];

  return {
    ...project,
    status: known.includes(project.status) ? project.status : "unclassified",
    statusSource: project.statusSource === "declared" ? "declared" : "inferred",
    promoted: project.promoted ?? null,
    lastCommitAt: project.lastCommitAt ?? null,
    recentCommits: project.recentCommits ?? [],
    sinceSessionCommits: project.sinceSessionCommits ?? [],
    linkedWorktrees: project.linkedWorktrees ?? [],
    nextStep: project.nextStep ?? "",
    notePath: project.notePath ?? null,
    warnings: project.warnings ?? []
  };
}

function writeLocalState(state: OlympusState): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function clearLegacyState(): void {
  LEGACY_KEYS.forEach((key) => window.localStorage.removeItem(key));
}

function mergeById<T extends { id: string }>(seedItems: T[], storedItems: T[]): T[] {
  const merged = new Map<string, T>();

  seedItems.forEach((item) => merged.set(item.id, item));
  storedItems.forEach((item) => merged.set(item.id, { ...merged.get(item.id), ...item }));

  return Array.from(merged.values());
}

function mergeKnownIds<T extends { id: string }>(seedItems: T[], storedItems: T[]): T[] {
  const merged = new Map<string, T>();

  seedItems.forEach((item) => merged.set(item.id, item));
  storedItems.forEach((item) => {
    if (merged.has(item.id)) {
      merged.set(item.id, { ...merged.get(item.id), ...item });
    }
  });

  return seedItems.map((item) => merged.get(item.id) ?? item);
}
