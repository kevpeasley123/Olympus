//! Chat delivery receipts for harness briefs. A generation may instead be an
//! experiment, an Armory run, or a stopped worker. It proves no publication.
//! The two internal checks use the existing run-keyed ledger. Neither stores
//! chat text. A receipt records a historical save, never a read or playback.
use super::expectations::CheckStat;
use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest, Sha256};

pub(crate) const STOPPED: &str = "Brief stopped at your request.";

pub(crate) fn destination(run: &str, chat: &str) -> String {
    format!(
        "{:x}",
        Sha256::digest(format!("brief/{run}\0{chat}").as_bytes())
    )
}

pub(super) fn request(c: &Connection, run: &str, chat: &str) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO expectation_checks(check_id,run_id,passed,detail)
         VALUES('brief.requested',?1,1,?2)",
        params![run, destination(run, chat)],
    )?;
    Ok(())
}

pub(super) fn mail_limit(c: &Connection, run: &str) -> Option<String> {
    c.query_row(
        "SELECT detail FROM expectation_checks WHERE check_id='brief.mail-limit'
         AND run_id=?1 AND passed=0 AND detail IN ('busy','failed','unknown','behind')",
        [run], |row| row.get(0),
    ).ok()
}

pub(super) fn record_limit(c: &Connection, run: &str, reason: &str) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO expectation_checks(check_id,run_id,passed,detail)
         VALUES('brief.mail-limit',?1,0,?2)",
        params![run,reason],
    )?;
    Ok(())
}

pub(super) fn active(c: &Connection, chat: &str) -> rusqlite::Result<Option<String>> {
    let row = c
        .query_row(
            "SELECT r.id,q.detail FROM agent_runs r JOIN expectation_checks q ON q.run_id=r.id
         WHERE q.check_id='brief.requested' AND q.passed=1 AND r.skill_id='opening-brief'
           AND r.status='running' AND r.parent_run IS NULL",
            [],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
        )
        .optional()?;
    Ok(row.and_then(|(run, binding)| (destination(&run, chat) == binding).then_some(run)))
}

/// Only called for a first, non-imported insert, inside the message transaction.
/// A later metadata update or an unrelated message cannot retroactively qualify.
pub(super) fn saved(c: &Connection, chat: &str, message: &str) -> rusqlite::Result<()> {
    let Some(run) = message
        .strip_prefix("conversation-briefing-")
        .filter(|id| id.starts_with("skill-"))
    else {
        return Ok(());
    };
    c.execute(
        "INSERT INTO expectation_checks(check_id,run_id,passed)
         SELECT 'brief.delivered',r.id,1 FROM agent_runs r
         JOIN expectation_checks q ON q.check_id='brief.requested' AND q.run_id=r.id
         JOIN conversation_messages m ON m.id=?1 AND m.conversation_id=?2
         WHERE r.id=?3 AND q.detail=?4 AND q.passed=1 AND r.skill_id='opening-brief'
           AND r.status='completed' AND r.parent_run IS NULL AND r.finished_at IS NOT NULL
           AND m.role='assistant' AND length(trim(m.content))>0
           AND CASE WHEN json_valid(r.output_json) THEN json_extract(r.output_json,'$.brief') END=m.content
         ON CONFLICT(check_id,run_id) DO NOTHING",
        params![message,chat,run,destination(run,chat)]
    )?;
    Ok(())
}

pub(super) fn stat(c: &Connection, since: &str) -> rusqlite::Result<CheckStat> {
    // Give the UI time to commit the completed reply. Late saves still count.
    let mut query = c.prepare(
        "SELECT r.status,d.passed IS 1 FROM agent_runs r
         JOIN expectation_checks q ON q.check_id='brief.requested' AND q.run_id=r.id AND q.passed=1
         LEFT JOIN expectation_checks d ON d.check_id='brief.delivered' AND d.run_id=r.id
         WHERE r.skill_id='opening-brief' AND r.parent_run IS NULL AND r.status IN ('completed','failed')
           AND COALESCE(r.error,'')<>?2 AND r.started_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now',?1)
           AND (r.status='failed' OR d.passed=1 OR julianday(r.finished_at)<=julianday('now','-1 minute'))
         ORDER BY r.started_at DESC,r.rowid DESC"
    )?;
    let mut rows = query.query(params![since, STOPPED])?;
    let mut result = CheckStat {
        id: "brief.delivered".into(),
        passed: 0,
        total: 0,
        last_failure: None,
    };
    while let Some(row) = rows.next()? {
        result.total += 1;
        let completed = row.get::<_, String>(0)? == "completed";
        if completed && row.get::<_, bool>(1)? {
            result.passed += 1;
        } else if result.last_failure.is_none() {
            result.last_failure = Some(
                if completed {
                    "Generated, but no matching chat save was recorded."
                } else {
                    "The requested brief did not finish."
                }
                .into(),
            );
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn publication_rolls_back_with_the_actual_chat_insert() {
        use crate::commands::persistence::{store_messages_in_transaction, ConversationMessage};
        let mut c = Connection::open_in_memory().unwrap();
        crate::commands::migrations::apply(&c).unwrap();
        c.execute_batch(r#"INSERT INTO agent_runs(id,skill_id,skill_version,engine,agent,status,finished_at,output_json)
            VALUES('skill-save','opening-brief',1,'fixture','zeus','completed',datetime('now','-2 minutes'),'{"brief":"A quiet morning."}');"#).unwrap();
        request(&c, "skill-save", "test-chat").unwrap();
        for (imported, commit) in [(true, false), (false, false), (false, true)] {
            let tx = c.transaction().unwrap();
            let msg = ConversationMessage {
                id: "conversation-briefing-skill-save".into(),
                role: "assistant".into(),
                content: "A quiet morning.".into(),
                timestamp: "08:30".into(),
                voice: None,
                mail: vec![],
                request: None,
                research: vec![],
                feedback: None,
                briefing: None,
                delivery: None,
                attachment: None,
                scope: None,
            };
            store_messages_in_transaction(&tx, "test-chat", vec![msg], imported).unwrap();
            assert_eq!(stat(&tx, "-7 days").unwrap().passed, i64::from(!imported));
            if commit {
                tx.commit().unwrap();
            } else {
                tx.rollback().unwrap();
            }
            let score = crate::commands::expectations::report(&c, 7).unwrap();
            let check = score
                .expectations
                .iter()
                .flat_map(|e| &e.checks)
                .find(|s| s.id == "brief.delivered")
                .unwrap();
            assert_eq!((check.passed, check.total), (i64::from(commit), 1));
        }
    }

    #[test]
    fn chat_publication_requires_a_matching_request_and_stored_answer() {
        let c = Connection::open_in_memory().unwrap();
        crate::commands::migrations::apply(&c).unwrap();
        let stats = || {
            let check = stat(&c, "-7 days").unwrap();
            (check.passed, check.total)
        };
        c.execute_batch(r#"
            INSERT INTO conversations(id,created_at,updated_at) VALUES('target',datetime('now'),datetime('now'));
            INSERT INTO agent_runs(id,skill_id,skill_version,engine,agent,status,finished_at,output_json)
              VALUES('skill-1','opening-brief',1,'fixture','zeus','running',NULL,'{"brief":"Original."}'),
                    ('skill-debug','opening-brief',1,'fixture','zeus','completed',datetime('now','-1 day'),'{}');
        "#).unwrap();
        assert!(active(&c, "target").unwrap().is_none());
        request(&c, "skill-1", "target").unwrap();
        assert_eq!(active(&c, "target").unwrap().as_deref(), Some("skill-1"));
        assert!(active(&c, "other").unwrap().is_none());
        assert_eq!(stats(), (0, 0));
        c.execute("UPDATE agent_runs SET status='completed',finished_at=datetime('now') WHERE id='skill-1'",[]).unwrap();
        assert!(active(&c, "target").unwrap().is_none());
        assert_eq!(stats(), (0, 0), "wait for the client save");
        c.execute(
            "UPDATE agent_runs SET finished_at=datetime('now','-3 minutes')",
            [],
        )
        .unwrap();
        assert_eq!(stats(), (0, 1), "diagnostic generation excluded");
        let message = "conversation-briefing-skill-1";
        c.execute("INSERT INTO conversation_messages(id,conversation_id,role,content,timestamp,created_at)
            VALUES(?1,'target','assistant','Changed.','12:00',datetime('now'))",[message]).unwrap();
        saved(&c, "target", message).unwrap();
        assert_eq!(stats(), (0, 1));
        c.execute("UPDATE conversation_messages SET content='Original.'", [])
            .unwrap();
        saved(&c, "other", message).unwrap();
        assert_eq!(stats(), (0, 1));
        saved(&c, "target", message).unwrap();
        saved(&c, "target", message).unwrap();
        assert_eq!(stats(), (1, 1));
        c.execute("DELETE FROM conversation_messages", []).unwrap();
        assert_eq!(
            stats(),
            (1, 1),
            "historical receipt survives content deletion"
        );
        request(&c, "skill-debug", "target").unwrap();
        c.execute(
            "UPDATE agent_runs SET status='failed',error=?1 WHERE id='skill-debug'",
            [STOPPED],
        )
        .unwrap();
        assert_eq!(stats(), (1, 1), "explicit stops excluded");
        c.execute(
            "UPDATE agent_runs SET error='other' WHERE id='skill-debug'",
            [],
        )
        .unwrap();
        assert_eq!(stats(), (1, 2));
    }
}
