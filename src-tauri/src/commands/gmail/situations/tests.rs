use super::*;

fn brief_attention_context(c: &Connection) -> Value {
    let response = crate::commands::tool_server::handle(c, None,
        &json!({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"recent_activity","arguments":{}}})).unwrap();
    assert_eq!(response["result"]["isError"], false);
    serde_json::from_str::<Value>(response["result"]["content"][0]["text"].as_str().unwrap()).unwrap()["mailAttention"].clone()
}

fn seed_brief_attention(c: &Connection, thread: &str) -> String {
    let sig = thread_signatures(c, &account(c).unwrap()).unwrap()[thread].0.clone();
    let at = chrono::Utc::now().timestamp_millis();
    c.execute("INSERT INTO communication_situation_sources VALUES('fixture',?1,?2,NULL,?3,'now')", params![thread,sig,
        json!({"threadId":thread,"subject":"Appointment","timestamp":at,"attention":{"messageId":thread,"title":"Confirmation requested","why":"An appointment is tomorrow","action":"Check whether the proposed window works"},"evidenceRefs":[{"messageId":thread,"timestamp":at}]}).to_string()]).unwrap();
    sig
}

#[test]
fn briefing_receives_current_attention_pointers_without_database_writes() {
    let db=database(); mail(&db,"appointment","Please confirm tomorrow's appointment.");
    let c=db.0.lock().unwrap(); seed_brief_attention(&c,"appointment");
    c.execute("DELETE FROM communication_situation_state",[]).unwrap();
    c.execute_batch("PRAGMA query_only=ON").unwrap();
    let found=brief_attention_context(&c);
    assert_eq!(found["items"][0]["threadId"],"appointment", "the brief must see the attention candidate already visible in the app");
    assert_eq!(found["items"][0]["generatedSuggestion"]["title"],"Confirmation requested");
    assert_eq!(found["items"][0]["requiresThreadRead"],true);
    assert_eq!(c.query_row("SELECT count(*) FROM communication_situation_state",[],|r|r.get::<_,i64>(0)).unwrap(),0);
}

#[test]
fn briefing_attention_respects_feedback_and_changed_source_identity() {
    let db=database(); mail(&db,"appointment","Please confirm tomorrow.");
    let mut c=db.0.lock().unwrap(); let sig=seed_brief_attention(&c,"appointment");
    for (revision,action,text) in [(0,"corrected","Already arranged a different time"),(1,"handled",""),(2,"dismissed",""),(3,"snoozed","")] {
        learning::change(&mut c,learning::LearningRequest{account_id:"fixture".into(),thread_id:"appointment".into(),signature:sig.clone(),expected_revision:revision,action:action.into(),text:text.into()}).unwrap();
        let found=brief_attention_context(&c);
        if action=="corrected" {
            assert_eq!(found["items"][0]["operatorCorrection"],text);
            c.execute("INSERT OR REPLACE INTO settings(key,value) VALUES('chatMemory.use','false')",[]).unwrap();
            assert!(brief_attention_context(&c)["items"].as_array().unwrap().is_empty(),"do not publish a contradicted suggestion without its disabled correction");
            c.execute("UPDATE settings SET value='true' WHERE key='chatMemory.use'",[]).unwrap();
        }
        else {assert!(found["items"].as_array().unwrap().is_empty(),"{action} must stay suppressed")}
    }
    c.execute("UPDATE gmail_messages SET fingerprint='changed'",[]).unwrap();
    assert!(brief_attention_context(&c)["items"].as_array().unwrap().is_empty(),"stale generated attention cannot become current after mail changes");
}

#[test]
fn briefing_attention_forgets_evidence_and_keeps_account_and_horizon_boundaries() {
    let db=database(); mail(&db,"appointment","Private appointment.");
    let mut c=db.0.lock().unwrap(); let sig=seed_brief_attention(&c,"appointment");
    for (rev,action) in [(0,"corrected"),(1,"forget")] {
        learning::change(&mut c,learning::LearningRequest{account_id:"fixture".into(),thread_id:"appointment".into(),signature:sig.clone(),expected_revision:rev,action:action.into(),text:if rev==0 {"FORGOTTEN_SENTINEL".into()} else {String::new()}}).unwrap();
    }
    assert!(!brief_attention_context(&c).to_string().contains("FORGOTTEN_SENTINEL"));
    assert!(brief_attention_context(&c)["items"].as_array().unwrap().is_empty());
    c.execute("DELETE FROM email_learning",[]).unwrap();
    c.execute("UPDATE communication_situation_sources SET payload_json=json_remove(payload_json,'$.attentionDecision')",[]).unwrap();
    for condition in ["available=0","in_scope=0","internal_date=1"] {
        c.execute_batch("SAVEPOINT candidate_test").unwrap();
        c.execute(&format!("UPDATE gmail_messages SET {condition}"),[]).unwrap();
        assert!(brief_attention_context(&c)["items"].as_array().unwrap().is_empty(),"{condition}");
        c.execute_batch("ROLLBACK TO candidate_test; RELEASE candidate_test").unwrap();
    }
    store::disconnect(&c,"fixture").unwrap();
    store::connect(&c,"other","other@example.invalid",30).unwrap();
    assert!(brief_attention_context(&c)["items"].as_array().unwrap().is_empty());
    c.execute("UPDATE gmail_accounts SET enabled=0",[]).unwrap();
    assert_eq!(brief_attention_context(&c)["unavailable"],true);
}

#[test]
fn briefing_attention_is_bounded_without_exposing_aggregate_or_private_context() {
    let db=database();
    for i in 0..12 {let id=format!("mail-{i}");mail(&db,&id,"Please confirm.");seed_brief_attention(&db.0.lock().unwrap(),&id);}
    let c=db.0.lock().unwrap();
    c.execute("INSERT INTO communication_situations(account_id,id,title,briefing_json,updated_at) VALUES('fixture','private','PRIVATE_AGGREGATE','invalid-json','now')",[]).unwrap();
    c.execute("INSERT INTO communication_situation_contexts VALUES('fixture','private','{\"summary\":\"PRIVATE_DOCUMENT\"}','now')",[]).unwrap();
    let found=brief_attention_context(&c);
    assert_eq!(found["items"].as_array().unwrap().len(),10);
    assert_eq!(found["hasMore"],true);
    assert!(!found.to_string().contains("PRIVATE_"));
    assert!(found["items"].as_array().unwrap().iter().all(|i|i["requiresThreadRead"]==true && i.get("original").is_none()));
}

#[test]
fn outcome_from_previous_account_cannot_write_current_account_error() {
    let db = database();
    let started_account = account(&db.0.lock().unwrap()).unwrap().id;
    {
        let c = db.0.lock().unwrap();
        store::disconnect(&c, &started_account).unwrap();
        store::connect(&c, "other-review-account", "other@example.invalid", 30).unwrap();
        ensure(&c, "other-review-account").unwrap();
    }
    record_outcome(&db, &started_account, &Err("situation_context_changed_retry".into()));
    let c = db.0.lock().unwrap();
    let error: Option<String> = c.query_row("SELECT last_error FROM communication_situation_state WHERE account_id='other-review-account'", [], |r| r.get(0)).unwrap();
    assert!(error.is_none(), "an outcome from {started_account} must not contaminate the new account");
}
#[test]
fn waiting_for_analysis_preserves_real_failure_backoff() {
    let mut state = Backoff::default();
    state.record(Some("fixture"), &Err("model_failed".into()), 100);
    let before = state.for_account("fixture");
    state.record(Some("fixture"), &Err("analysis_waiting:generation_protection".into()), 200);
    assert_eq!(state.for_account("fixture"), before);
    let mut empty = Backoff::default();
    empty.record(Some("fixture"), &Err("analysis_waiting:generation_protection".into()), 200);
    assert_eq!(empty.for_account("fixture"), (0, 0));
}
#[test]
fn private_context_is_ui_only_and_account_scoped() {
    let db=database();let mut c=db.0.lock().unwrap();
    c.execute("INSERT INTO communication_situations(account_id,id,title,updated_at) VALUES('fixture','house','Home','now')",[]).unwrap();
    c.execute("INSERT INTO communication_situation_contexts VALUES('fixture','house',?1,'now')",[json!({"summary":"PRIVATE_DOCUMENT_SENTINEL","entities":[]}).to_string()]).unwrap();
    c.execute("INSERT INTO communication_situation_contexts VALUES('other','house','{\"summary\":\"OTHER_ACCOUNT\"}','now')",[]).unwrap();
    assert!(!json!(situations(&c,"fixture").unwrap()).to_string().contains("PRIVATE_DOCUMENT_SENTINEL"));
    let ui=snapshot(&c).unwrap().to_string();assert!(ui.contains("PRIVATE_DOCUMENT_SENTINEL"));assert!(!ui.contains("OTHER_ACCOUNT"));
    assert_eq!(edit(&mut c,"house",Edit::Merge,"house").unwrap_err(),"cannot_merge_into_itself");
}
pub(super) fn database() -> Db {
    let c = Connection::open_in_memory().unwrap();
    c.execute_batch(crate::commands::migrations::TEST_SCHEMA)
        .unwrap();
    store::connect(&c, "fixture", "operator@example.invalid", 30).unwrap();
    ensure(&c, "fixture").unwrap();
    Db(std::sync::Mutex::new(c))
}
pub(super) fn mail(db: &Db, id: &str, body: &str) {
    let c = db.0.lock().unwrap();
    let time = chrono::Utc::now().timestamp_millis() - 1000;
    let m = json!({"provider":"gmail","accountId":"fixture","id":id,"threadId":id,"historyId":"1","sender":"Lender <lender@example.invalid>","recipients":"operator@example.invalid","cc":"agent@example.invalid","subject":"Purchase documents","internalDate":time,"rfcMessageId":"","inReplyTo":"","references":"","labels":["INBOX"],"canonicalText":body,"cleanText":body,"snippet":body,"attachments":[],"retrievedAt":now(),"bodyStatus":"text_available","fingerprint":content_fingerprint(body)});
    c.execute(
        "INSERT OR REPLACE INTO gmail_messages VALUES('fixture',?1,?1,?2,1,1,?3,?4)",
        params![id, time, content_fingerprint(body), m.to_string()],
    )
    .unwrap();
}
#[test]
fn merge_preserves_sources_updates_and_drafts_and_restore_is_scoped() {
    let db = database();
    let mut c = db.0.lock().unwrap();
    for id in ["a", "b"] {
        c.execute("INSERT INTO communication_situations(account_id,id,title,updated_at) VALUES('fixture',?1,?1,'now')",[id]).unwrap();
    }
    c.execute(
        "INSERT INTO communication_situation_sources VALUES('fixture','aa','fp','a','{}','now')",
        [],
    )
    .unwrap();
    c.execute("INSERT INTO communication_situation_updates VALUES('fixture','u','a','Operator context','now')",[]).unwrap();
    c.execute(
        "INSERT INTO communication_situation_drafts VALUES('fixture','d','a','aa','{}',1,'now')",
        [],
    )
    .unwrap();
    edit(&mut c, "a", Edit::Merge, "b").unwrap();
    for table in [
        "communication_situation_sources",
        "communication_situation_updates",
        "communication_situation_drafts",
    ] {
        let id: String = c
            .query_row(&format!("SELECT situation_id FROM {table}"), [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(id, "b")
    }
    assert!(edit(&mut c, "a", Edit::Restore, "").is_err());
    assert!(edit(&mut c, "unknown", Edit::Rename, "x").is_err());
    edit(&mut c, "b", Edit::Dismiss, "").unwrap();
    edit(&mut c, "b", Edit::Restore, "").unwrap();
    assert_eq!(revision(&c, "fixture").unwrap(), 3);
}
#[test]
fn account_disconnect_hides_situations() {
    let db = database();
    let c = db.0.lock().unwrap();
    store::disconnect(&c, "fixture").unwrap();
    assert!(snapshot(&c).is_err());
}
#[test]
fn background_failures_back_off_to_a_bounded_ceiling() {
    assert_eq!(backoff_ms(1), 300_000);
    assert_eq!(backoff_ms(2), 600_000);
    assert_eq!(backoff_ms(5), 4_800_000);
    assert_eq!(backoff_ms(7), 14_400_000);
    assert_eq!(backoff_ms(u32::MAX), 14_400_000);
}
#[test]
fn backoff_is_reported_only_for_the_account_that_failed() {
    let mut state = Backoff::default();
    let failed: Result<RefreshOutcome, String> = Err("situation_model_failed".into());
    state.record(Some("fixture"), &failed, 1_000);
    state.record(Some("fixture"), &failed, 2_000);
    assert_eq!(state.for_account("fixture"), (2, 2_000 + backoff_ms(2)));
    assert_eq!(state.for_account("other"), (0, 0));
    let db = database();
    let c = db.0.lock().unwrap();
    let (failures, resume_at) = state.for_account("other");
    assert!(understanding(&c, "other", failures, resume_at, 1_500).unwrap()["nextAttemptAt"].is_null());
    let (failures, resume_at) = state.for_account("fixture");
    assert!(!understanding(&c, "fixture", failures, resume_at, 2_500).unwrap()["nextAttemptAt"].is_null());
    // Another account failing starts its own count and releases the first.
    state.record(Some("other"), &failed, 3_000);
    assert_eq!(state.for_account("other"), (1, 3_000 + backoff_ms(1)));
    assert_eq!(state.for_account("fixture"), (0, 0));
    // Not connected or a busy database is not a failed attempt.
    state.record(None, &Err("gmail_not_connected".into()), 4_000);
    assert_eq!(state.for_account("other"), (1, 3_000 + backoff_ms(1)));
    state.record(Some("other"), &Ok(RefreshOutcome::Completed), 5_000);
    assert_eq!(state.for_account("other"), (0, 0));
}
#[test]
fn understanding_reports_last_published_run_and_real_backoff_only() {
    let db = database();
    let c = db.0.lock().unwrap();
    let fresh = understanding(&c, "fixture", 0, 0, 1_000).unwrap();
    assert!(fresh["lastSuccessAt"].is_null());
    assert!(fresh["lastAttemptAt"].is_null());
    assert!(fresh["nextAttemptAt"].is_null());
    let run = |id: &str, account: &str, graph: &str, status: &str, finished: &str| {
        c.execute(
            "INSERT INTO communication_runs VALUES(?1,?2,30,?4,?3)",
            params![id, account, json!({"graph":graph,"status":status,"finishedAt":finished}).to_string(), status],
        )
        .unwrap();
    };
    run("ok", "fixture", GRAPH, "completed", "2026-09-12T18:00:00Z");
    run("failed-later", "fixture", GRAPH, "failed", "2026-09-12T19:00:00Z");
    run("thread-triage", "fixture", "communication-intelligence/v4", "completed", "2026-09-12T20:00:00Z");
    run("other-account", "other", GRAPH, "completed", "2026-09-12T21:00:00Z");
    c.execute("UPDATE communication_situation_state SET last_attempt=1757700000000 WHERE account_id='fixture'", []).unwrap();
    // A failed attempt and thread triage do not count as understanding published.
    let status = understanding(&c, "fixture", 2, 5_000, 1_000).unwrap();
    assert_eq!(status["lastSuccessAt"], "2026-09-12T18:00:00Z");
    assert_eq!(status["lastAttemptAt"], "2025-09-12T18:00:00+00:00");
    assert_eq!(status["failures"], 2);
    assert_eq!(status["nextAttemptAt"], "1970-01-01T00:00:05+00:00");
    // A resume time already passed is not presented as a pending backoff.
    assert!(understanding(&c, "fixture", 2, 5_000, 6_000).unwrap()["nextAttemptAt"].is_null());
    assert!(understanding(&c, "fixture", 0, 5_000, 1_000).unwrap()["nextAttemptAt"].is_null());
}
#[test]
fn snapshot_revision_is_stable_and_short_circuits_unchanged_polls() {
    let value = json!({"situations":[{"id":"a","title":"Home"}],"enabled":true});
    let first = with_revision(value.clone(), None);
    let revision = first["revision"].as_str().unwrap().to_string();
    assert_eq!(first["situations"][0]["title"], "Home");
    assert_eq!(with_revision(value.clone(), Some(&revision)), json!({"unchanged":true,"revision":revision}));
    let changed = with_revision(json!({"situations":[{"id":"a","title":"Home purchase"}],"enabled":true}), Some(&revision));
    assert_ne!(changed["revision"], json!(revision));
    assert_eq!(changed["situations"][0]["title"], "Home purchase");
    assert!(changed.get("unchanged").is_none());
}

/// The situation `scripts/acceptance/seed-db.mjs` seeds, through the real snapshot.
#[test]
#[ignore = "requires a database seeded by scripts/acceptance/seed-db.mjs; run with --ignored"]
fn debug_snapshot_the_seeded_acceptance_situation() {
    let path = std::env::var_os("OLYMPUS_TEST_ACCEPTANCE_DB").expect("set OLYMPUS_TEST_ACCEPTANCE_DB");
    let c = Connection::open(path).unwrap();
    let ui = snapshot(&c).unwrap();
    let situation = ui["situations"].as_array().unwrap().iter().find(|s| s["id"] == "acceptance-office-move").expect("the seeded situation");
    assert_eq!(situation["state"], "active");
    assert_eq!(situation["localContext"]["workstreams"].as_array().unwrap().len(), 3);
    assert!(situation["localContext"]["sources"].as_array().unwrap().iter().all(|s| std::path::Path::new(s["path"].as_str().unwrap()).is_file()));
}
