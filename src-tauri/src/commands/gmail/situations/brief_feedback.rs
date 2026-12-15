//! Connect one original thread in a published Olympians brief to the existing
//! local feedback flow. The ledger holds only a digest. It never grants authority
//! to edit mail. A saved operator statement and a separate confirmation are needed.
use super::*;
use crate::commands::{
    brief_chat_receipts::destination, brief_mail_sources::SourceReads, chat_memory,
};
use sha2::{Digest, Sha256};

pub(super) const PREFIX: &str = "conversation-briefing-skill-";

pub(super) fn statement_hash(message: &str, text: &str) -> String {
    let input = json!(["olympus/pending-statement/v1", message, text]);
    format!("{:x}", Sha256::digest(input.to_string().as_bytes()))
}

fn thread(answer: &Value) -> Option<&str> {
    let mut found = None;
    for item in answer["items"].as_array()? {
        for source in item["sources"].as_array()? {
            if source["tool"] != "read_mail_thread" {
                continue;
            }
            if source["verified"] != true || source["paged"] == true {
                return None;
            }
            let id = source["reference"].as_str()?;
            if id.is_empty() || id.len() > 256 || found.is_some_and(|known| known != id) {
                return None;
            }
            found = Some(id);
        }
    }
    found
}

fn digest(run: &str, body: &str, source: &Value) -> String {
    let input = json!(["olympus/brief-feedback/v1", run, body, source]);
    format!("{:x}", Sha256::digest(input.to_string().as_bytes()))
}

fn current_source(c: &Connection, id: &str) -> Option<Value> {
    let a = account(c).ok()?;
    let (signature, _) = thread_signatures(c, &a).ok()?.remove(id)?;
    let revision = learning::stored_revision(c, &a.id, id).ok()?;
    Some(json!({
        "accountId":a.id,"threadId":id,"signature":signature,"revision":revision,"subject":""
    }))
}

/// Optional. Missing permission, an unavailable store or an incomplete read
/// disables local editing and leaves the supported briefing usable.
pub(crate) fn issue(c: &Connection, run: &str, answer: &Value, reads: &SourceReads) -> Option<()> {
    let id = thread(answer)?;
    let (account_id, signature) = reads.thread_version(id)?;
    for key in ["chatMemory.learn", "chatMemory.use"] {
        if !chat_memory::preference(c, key).ok()? {
            return None;
        }
    }
    let source = current_source(c, id)?;
    if source["accountId"] != account_id.as_str() || source["signature"] != signature.as_str() {
        return None;
    }
    let body = answer.to_string();
    let result = c
        .execute(
            "INSERT INTO expectation_checks(check_id,run_id,passed,detail)
         SELECT 'brief.feedback-target', r.id, 1, ?3 FROM agent_runs r
         JOIN expectation_checks q ON q.run_id=r.id AND q.check_id='brief.requested' AND q.passed=1
         WHERE r.id=?1 AND r.output_json=?2 AND r.skill_id='opening-brief'
           AND r.status='completed' AND r.parent_run IS NULL AND r.finished_at IS NOT NULL
         ON CONFLICT(check_id,run_id) DO NOTHING",
            params![run, body, digest(run, &body, &source)],
        )
        .ok()?;
    (result == 1).then_some(())
}

/// Reconstruct from native records every time. A browser-provided feedback
/// object, a preview and a standalone run cannot nominate a thread.
pub(super) fn target(c: &Connection, chat: &str, message: &str) -> Option<Value> {
    if !message.starts_with(PREFIX) {
        return None;
    }
    let run = message.strip_prefix("conversation-briefing-")?;
    let (body,proof): (String,String) = c.query_row(
        "SELECT r.output_json,f.detail FROM agent_runs r
         JOIN expectation_checks f ON f.run_id=r.id AND f.check_id='brief.feedback-target' AND f.passed=1
         JOIN expectation_checks q ON q.run_id=r.id AND q.check_id='brief.requested' AND q.passed=1
         JOIN expectation_checks d ON d.run_id=r.id AND d.check_id='brief.delivered' AND d.passed=1
         JOIN conversation_messages m ON m.id=?1 AND m.conversation_id=?2
         WHERE r.id=?3 AND q.detail=?4 AND r.skill_id='opening-brief' AND r.parent_run IS NULL
           AND r.status='completed' AND r.finished_at IS NOT NULL AND m.role='assistant'
           AND NOT EXISTS(SELECT 1 FROM conversation_imports WHERE message_id=m.id)
           AND json_extract(r.output_json,'$.brief')=m.content",
        params![message,chat,run,destination(run,chat)], |row| Ok((row.get(0)?,row.get(1)?))
    ).ok()?;
    let answer: Value = serde_json::from_str(&body).ok()?;
    let source = current_source(c, thread(&answer)?)?;
    (proof == digest(run, &body, &source)).then_some(source)
}
