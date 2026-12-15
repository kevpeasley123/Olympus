import {
  cancelDelegationProposal, fetchDelegationReview, listDelegationRuns, prepareDelegationResume, prepareDelegationRun,
  resumeDelegationRun, runDelegationCheck, startDelegationRun, type ApprovalProposal, type CheckEvidence, type DelegationRun,
} from "./delegation";

/**
 * Coding work for Hephaestus, asked for and approved from the chat window or
 * the microphone. The delegation machinery is unchanged: every stage is still
 * a prepared proposal that Kevin approves, in an isolated worktree, with
 * nothing committed, pushed or merged. What this adds is the loop around it:
 * Olympus watches the run, runs the recorded checks itself when the work stops,
 * and offers one revision when a check fails (docs/LOOPS.md).
 *
 * Only Kevin's own typed or spoken words reach these matchers. Nothing a model,
 * a note or an email says can start or approve a run.
 */
export interface CodingRequest { projectId: string; projectName: string; task: string }
export interface ProjectName { id: string; name: string }
type Stage = "plan" | "build" | "revise";
interface Pending { stage: Stage; proposal: ApprovalProposal; request: CodingRequest; runId: string | null }

const ASK = /^(?:please\s+)?(?:have|ask|get|tell|let)\s+hephaestus\s+(?:to\s+)?([\s\S]+)$/i, ADDRESS = /^@?hephaestus\s*[,:—-]\s*([\s\S]+)$/i;
const APPROVE = /^(?:yes[, ]+)?(?:approve|approved|i approve|go ahead|send (?:him|it) back)[.!]?$/i, CANCEL = /^(?:cancel|cancel (?:it|that)|never ?mind|stop)[.!]?$/i;
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A request for Hephaestus, with the project it names; `ask` when it names none and there is more than one. */
export function matchCodingRequest(text: string, projects: readonly ProjectName[]): CodingRequest | { ask: string } | null {
  const trimmed = text.trim(), match = ASK.exec(trimmed) ?? ADDRESS.exec(trimmed);
  const task = match?.[1].trim();
  if (!task || task.endsWith("?")) return null;
  const named = projects.filter(p => p.name.trim() && new RegExp(`(?:^|[^a-z0-9])${escaped(p.name.trim())}(?:[^a-z0-9]|$)`, "i").test(task)).sort((a, b) => b.name.length - a.name.length)[0];
  const project = named ?? (projects.length === 1 ? projects[0] : null);
  if (!project) return { ask: projects.length ? `Which project? Say it again with the name: ${projects.slice(0, 6).map(p => p.name).join(", ")}.` : "No project is tracked yet, so there is nowhere for Hephaestus to work." };
  return { projectId: project.id, projectName: project.name, task };
}

/** "Approve" or "cancel", and nothing longer: an approval is never read out of a sentence. */
export function matchCodingAnswer(text: string): "approve" | "cancel" | null {
  const trimmed = text.trim();
  return APPROVE.test(trimmed) ? "approve" : CANCEL.test(trimmed) ? "cancel" : null;
}

const short = (text: string, limit: number) => text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
/** The criteria a spoken task gets: the task itself, and that nothing existing broke. */
export const defaultCriteria = (task: string) => [short(`Done as asked: ${task}`, 400), "The project still builds and its existing tests pass."];

export function describeProposal(stage: Stage, request: CodingRequest, detail: string | null): string {
  if (stage === "plan") return `Hephaestus can take this on in ${request.projectName}: ${short(request.task, 300)} First he plans, reading only. Say "approve" to start, or "cancel".`;
  if (stage === "build") return `Hephaestus has a plan for ${request.projectName}. ${detail ? `${short(detail, 600)} ` : ""}Building it means edits in a separate copy on his own branch; nothing is committed, pushed or merged. Say "approve" to let him build it, or "cancel".`;
  return `${detail ?? "A check failed."} He can go back once to fix it. Say "approve" to send him back, or "cancel" to leave it for review.`;
}

const label = (check: CheckEvidence, names: Record<string, string>) => names[check.checkName] ?? check.checkName;
/** What the checks showed, in a sentence, and the first one that failed. */
export function describeChecks(run: Pick<DelegationRun, "projectName" | "changedFiles">, checks: readonly CheckEvidence[], names: Record<string, string> = {}): { text: string; failed: CheckEvidence | null } {
  const files = `${run.changedFiles.length} file${run.changedFiles.length === 1 ? "" : "s"} changed`;
  if (!checks.length) return { text: `Hephaestus finished in ${run.projectName}, ${files}. No check could run here, so it is unverified. Review it in the Project tab; nothing is pushed or merged.`, failed: null };
  const failed = checks.find(c => c.exitCode !== 0) ?? null;
  const results = checks.map(c => `${label(c, names)} ${c.exitCode === 0 ? "passed" : "failed"}`).join(", ");
  return { text: `Hephaestus finished in ${run.projectName}, ${files}. ${results}.${failed ? "" : " Review it in the Project tab; nothing is pushed or merged."}`, failed };
}

type Reply = Pick<import("../types").ConversationMessage, "id" | "role" | "content">;
type Say = (text: string) => Promise<Reply>;
interface Slot { chatId: string; next?: Pending; offer?: Reply; description?: string }
const slots = new Map<string, Slot>();
const active = (slot: Slot) => slots.get(slot.chatId) === slot;
export const codingPending = (chatId: string) => !!slots.get(chatId)?.offer;
export function forgetCoding(chatId: string) {
  const proposal = slots.get(chatId)?.next?.proposal;
  slots.delete(chatId);
  if (proposal) void cancelDelegationProposal(proposal.id).catch(() => undefined);
}

const lapsed = (proposal: ApprovalProposal) => Date.now() / 1000 >= proposal.expiresAt - 5;
const prepare = (stage: Stage, request: CodingRequest, runId: string | null) =>
  stage === "plan" || !runId ? prepareDelegationRun(request.projectId, request.task, defaultCriteria(request.task)) : prepareDelegationResume(runId);

async function offer(slot: Slot, say: Say, text: string) {
  slot.offer = undefined;
  slot.description ??= text;
  try {
    const message = await say(text);
    if (active(slot)) slot.offer = message;
    return message;
  } catch (error) {
    if (active(slot)) forgetCoding(slot.chatId);
    throw error;
  }
}

export async function proposeCoding(chatId: string, request: CodingRequest, say: Say) {
  if (slots.has(chatId) && !codingPending(chatId)) return say("Hephaestus is already working in this chat. Check the Project tab for progress.");
  forgetCoding(chatId);
  const slot: Slot = {chatId};
  slots.set(chatId, slot);
  try {
    const proposal = await prepare("plan", request, null);
    slot.next = { stage: "plan", proposal, request, runId: null };
    return await offer(slot, say, describeProposal("plan", request, null));
  } catch (error) {
    if (active(slot)) forgetCoding(chatId);
    throw error;
  }
}

const POLL_MS = 5_000, WATCH_MS = 60 * 60_000;
const ACTIVE = new Set(["approved", "preparing", "planning", "editing", "testing", "reviewing"]);

/** Follows one launch to where it stops, then says what happened and what, if anything, waits on Kevin. */
async function follow(slot: Slot, runId: string, request: CodingRequest, wait = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))): Promise<string> {
  for (let waited = 0; waited < WATCH_MS; waited += POLL_MS) {
    await wait(POLL_MS);
    if (!active(slot)) return "";
    const run = (await listDelegationRuns().catch(() => [])).find(r => r.id === runId);
    if (!run || ACTIVE.has(run.phase)) continue;
    if (run.phase === "waiting") {
      const proposal = await prepareDelegationResume(runId);
      slot.next = { stage: "build", proposal, request, runId };
      return describeProposal("build", request, run.checkpoint ?? run.milestone);
    }
    if (run.phase === "awaiting_review") return verify(slot, run, request);
    return `Hephaestus stopped in ${run.projectName}: ${run.error ?? run.milestone}. His work is kept; the Project tab has it.`;
  }
  return `Hephaestus is still working in ${request.projectName} after an hour. The Project tab shows where he is.`;
}

/** The verifier: every check this project supports, run by Olympus, not on request. */
async function verify(slot: Slot, run: DelegationRun, request: CodingRequest): Promise<string> {
  const review = await fetchDelegationReview(run.id);
  const names = Object.fromEntries(review.availableChecks.map(c => [c.id, c.label]));
  const checks: CheckEvidence[] = [];
  for (const option of review.availableChecks.filter(c => !c.unavailable)) {
    try { checks.push(await runDelegationCheck(run.id, option.id)); } catch { /* a check that cannot start is simply not evidence */ }
  }
  const outcome = describeChecks(run, checks, names);
  if (!outcome.failed) return outcome.text;
  // The backend allows one revision per run; a second failure lands here and is only reported.
  try {
    const proposal = await prepareDelegationResume(run.id);
    slot.next = { stage: "revise", proposal, request, runId: run.id };
    return describeProposal("revise", request, outcome.text);
  } catch { return `${outcome.text} He has already been sent back once, so this one is yours to review in the Project tab.`; }
}

/**
 * A short voice or chat approval applies only to the offer immediately above it.
 * Consume the offer before any await. A late continuation cannot replace a newer chat.
 */
export async function answerCoding(chatId: string, answer: "approve" | "cancel", previous: Reply | undefined, say: Say) {
  const slot = slots.get(chatId);
  if (!slot?.next || !slot.offer) return say("Nothing is waiting for your approval here.");
  const current = slot.next;
  const prompt = slot.offer;
  slot.offer = undefined;
  if (answer === "cancel") {
    forgetCoding(chatId);
    return say(current.runId ? "Cancelled. His work is kept in the Project tab." : "Cancelled. Nothing was started.");
  }
  if (previous?.role !== "assistant" || prompt.id !== previous.id || prompt.content !== previous.content) {
    return offer(slot, say, "I haven't started anything new. " + slot.description);
  }
  try {
    if (lapsed(current.proposal)) {
      current.proposal = await prepare(current.stage, current.request, current.runId);
      return await offer(slot, say, "The earlier approval expired. " + slot.description);
    }
    slot.next = undefined;
    slot.description = undefined;
    const run = current.stage === "plan" ? await startDelegationRun(current.proposal.id) : await resumeDelegationRun(current.proposal.id);
    void follow(slot, run.id, current.request)
      .catch(error => `I lost track of Hephaestus: ${error instanceof Error ? error.message : String(error)}. The Project tab has the run.`)
      .then(async text => {
        if (!active(slot)) return;
        if (slot.next) await offer(slot, say, text);
        else { slots.delete(chatId); await say(text); }
      }).catch(() => console.warn("[Olympus] Could not save coding update."));
    return say(current.stage === "plan" ? `Approved. Hephaestus is planning in ${current.request.projectName}. I will tell you when the plan is ready.`
    : current.stage === "build" ? "Approved. He is building it. I will run the checks when he stops and tell you what they show."
    : "Approved. He is fixing the failed check. This is his one revision.");
  } catch (error) {
    if (active(slot)) forgetCoding(chatId);
    throw error;
  }
}
