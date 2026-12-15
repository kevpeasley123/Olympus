import { invoke } from "@tauri-apps/api/core";
import { proposalEffect, readProposals, readVision, type Expectation, type Proposal } from "./loops";

/**
 * Kevin deciding on the weekly review's proposals and on his expectations from
 * the chat window or the microphone, since those are the only places he talks
 * to Olympus. Deliberately literal: a decision changes how Olympus behaves, so
 * only a short message that names the thing and the verb counts. A question
 * about proposals, or a sentence that merely mentions them, goes to the model.
 */
export interface ChatDecision { action: "accept" | "dismiss" | "list"; proposals: boolean; expectations: boolean }

// Match the entire utterance. A missing question mark in a transcript is common.
const clause = /^(?:(?:i |please )?(accept|approve|adopt|dismiss|reject|decline|what are|what were|show(?: me)?|list|read) )?(?:all (?:of )?)?(?:the )?(?:pending )?(proposals|expectations)$/;
function action(verb?: string): ChatDecision["action"] | undefined {
  if (!verb) return;
  if (["accept","approve","adopt"].includes(verb)) return "accept";
  if (["dismiss","reject","decline"].includes(verb)) return "dismiss";
  return "list";
}

export function matchChatDecision(text: string): ChatDecision | null {
  const normalized = text.trim().toLowerCase().replace(/[ \t]+/g, " ");
  const parts = normalized.replace(/[.!?]$/, "").split(/,? and /);
  if (parts.length > 2) return null;
  const first = clause.exec(parts[0]);
  const intent = action(first?.[1]);
  if (!first || !intent || (intent !== "list" && normalized.endsWith("?"))) return null;
  if (parts.length === 2) {
    const second = clause.exec(parts[1]);
    if (!second || first[2] === second[2] || (second[1] && action(second[1]) !== intent)) return null;
  }
  return { action: intent, proposals: parts.length === 2 || first[2] === "proposals",
    expectations: parts.length === 2 || first[2] === "expectations" };
}

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const count = (n: number, noun: string) => `${NUMBERS[n] ?? n} ${noun}${n === 1 ? "" : "s"}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const titles = (items: readonly { title: string }[]) => items.map(p => p.title).join("; ");

/** The reply for a decision, given what was waiting. Pure, so the wording is testable. */
export function describeDecision(decision: ChatDecision, waiting: { proposals: readonly Proposal[]; expectations: readonly Expectation[] }): string {
  const parts: string[] = [];
  if (decision.proposals) {
    const now = waiting.proposals.filter(p => proposalEffect(p) === "in-effect"), later = waiting.proposals.filter(p => proposalEffect(p) !== "in-effect");
    if (!waiting.proposals.length) parts.push("No proposals are waiting on you.");
    else if (decision.action === "list") parts.push(`${cap(count(waiting.proposals.length, "proposal"))} waiting: ${titles(waiting.proposals)}. Say "accept the proposals" or "dismiss the proposals".`);
    else if (decision.action === "dismiss") parts.push(`Dismissed ${count(waiting.proposals.length, "proposal")}. Nothing changes.`);
    else {
      if (now.length) parts.push(`Accepted. ${cap(count(now.length, "instruction"))} now in effect: ${titles(now)}.`);
      if (later.length) parts.push(`${now.length ? "" : "Accepted. "}${cap(count(later.length, "build task"))} for the next coding session: ${titles(later)}.`);
    }
  }
  if (decision.expectations) {
    const n = waiting.expectations.length;
    if (!n) parts.push("No expectations are waiting on you.");
    else if (decision.action === "list") parts.push(`${cap(count(n, "expectation"))} waiting: ${waiting.expectations.map(e => e.statement).join(" ")} Say "approve the expectations" to have me scored against them.`);
    else if (decision.action === "dismiss") parts.push(`Retired ${count(n, "expectation")}.`);
    else parts.push(`Approved ${count(n, "expectation")}. I am scored against them from now on.`);
  }
  return parts.join(" ");
}

/** Carries the decision out and says what changed. Only what is still `proposed` is touched. */
export async function applyChatDecision(decision: ChatDecision): Promise<string> {
  const proposals = decision.proposals ? (await readProposals()).filter(p => p.status === "proposed") : [];
  const expectations = decision.expectations ? ((await readVision())?.expectations ?? []).filter(e => e.status === "proposed") : [];
  if (decision.action !== "list") {
    await invoke("decide_pending_review", {
      proposalIds: decision.proposals ? proposals.map(p => p.id) : null,
      expectationIds: decision.expectations ? expectations.map(e => e.id) : null,
      accept: decision.action === "accept"
    });
  }
  return describeDecision(decision, { proposals, expectations });
}
