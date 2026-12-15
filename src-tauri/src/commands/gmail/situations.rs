//! Incremental situation state and explicit operator edits. Sending is deliberately absent.
pub mod drafts;
pub mod documents;
pub mod engine;
pub mod attention;
pub mod learning;
pub(crate) mod changes;
pub mod conversation_feedback;
pub(crate) mod brief_feedback;
pub(crate) mod analysis_provider;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod learning_tests;
use super::{now, store};
use crate::commands::{persistence::Db, vault_write::content_fingerprint};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::sync::Mutex;
use tauri::{Manager, State};
const GRAPH: &str = "communication-situations/v1";
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn account(c: &Connection) -> Result<store::Account, String> {
    store::account(c)?
        .filter(|a| a.enabled)
        .ok_or("gmail_not_connected".into())
}
fn ensure(c: &Connection, id: &str) -> Result<(), String> {
    c.execute(
        "INSERT OR IGNORE INTO communication_situation_state(account_id) VALUES(?1)",
        [id],
    )
    .map_err(err)?;
    Ok(())
}
fn revision(c: &Connection, id: &str) -> Result<i64, String> {
    c.query_row(
        "SELECT context_revision FROM communication_situation_state WHERE account_id=?1",
        [id],
        |r| r.get(0),
    )
    .map_err(err)
}
fn bump(c: &Connection, id: &str) -> Result<(), String> {
    c.execute("UPDATE communication_situation_state SET context_revision=context_revision+1,last_attempt=0 WHERE account_id=?1",[id]).map_err(err)?;
    Ok(())
}
fn rows(c: &Connection, sql: &str, id: &str) -> Result<Vec<Value>, String> {
    let mut q = c.prepare(sql).map_err(err)?;
    let raw = q
        .query_map([id], |r| r.get::<_, String>(0))
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    raw.into_iter()
        .map(|s| serde_json::from_str(&s).map_err(err))
        .collect()
}
fn situations(c: &Connection, id: &str) -> Result<Vec<Value>, String> {
    // Page the local catalog instead of making storage admission depend on a UI cap.
    let mut result=Vec::new();let mut cursor=String::new();
    loop {
        let mut q=c.prepare("SELECT json_object('id',id,'title',title,'state',state,'mergedInto',merged_into,'briefing',json(briefing_json),'updatedAt',updated_at) FROM communication_situations WHERE account_id=?1 AND id>?2 ORDER BY id LIMIT 96").map_err(err)?;
        let page=q.query_map(params![id,cursor],|r|r.get::<_,String>(0)).map_err(err)?.collect::<Result<Vec<_>,_>>().map_err(err)?;
        if page.is_empty(){break;}
        let count=page.len();
        for raw in page {let value:Value=serde_json::from_str(&raw).map_err(err)?;cursor=value["id"].as_str().ok_or("situation_identity_invalid")?.to_owned();result.push(value);}
        if count<96{break;}
    }
    Ok(result)
}
fn updates(c: &Connection, id: &str) -> Result<Vec<Value>, String> {
    rows(c,"SELECT json_object('id',id,'situationId',situation_id,'text',text,'at',at) FROM (SELECT * FROM communication_situation_updates WHERE account_id=?1 ORDER BY rowid DESC LIMIT 32) ORDER BY at",id)
}
fn observations(c: &Connection, id: &str) -> Result<Vec<Value>, String> {
    rows(c,"SELECT json_set(payload_json,'$.situationId',situation_id,'$.signature',signature,'$.updatedAt',updated_at) FROM communication_situation_sources WHERE account_id=?1 ORDER BY updated_at DESC,rowid DESC LIMIT 2000",id)
}
/// Fingerprints cover all eligible messages, even those outside the four-message excerpt cap.
fn thread_signatures(
    c: &Connection,
    a: &store::Account,
) -> Result<BTreeMap<String, (String, i64)>, String> {
    thread_signatures_for_window(c,a,chrono::Utc::now().timestamp_millis())
}
fn thread_signatures_for_window(
    c: &Connection,
    a: &store::Account,
    window_at: i64,
) -> Result<BTreeMap<String, (String, i64)>, String> {
    // Freeze the lower cutoff for one analysis run. Revalidation still includes
    // newly arrived mail up to the current time; elapsed time alone is not an edit.
    let mut q=c.prepare("SELECT id,thread_id,fingerprint,internal_date FROM gmail_messages WHERE account_id=?1 AND available=1 AND in_scope=1 AND internal_date BETWEEN ?2 AND ?3 ORDER BY thread_id,internal_date,id LIMIT 2001").map_err(err)?;
    let time = chrono::Utc::now().timestamp_millis();
    let rows = q
        .query_map(
            params![a.id, window_at - i64::from(a.horizon_days) * 86_400_000, time],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, i64>(3)?,
                ))
            },
        )
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    if rows.len() > 2000 {
        return Err("situation_cache_budget".into());
    }
    let mut grouped: BTreeMap<String, (String, i64)> = BTreeMap::new();
    for (id, t, fp, date) in rows {
        let entry = grouped.entry(t).or_default();
        entry.0.push_str(&format!("{id}:{fp}:{date}\n"));
        entry.1 = date;
    }
    for value in grouped.values_mut() {
        value.0 = content_fingerprint(&value.0);
    }
    Ok(grouped)
}
fn current(o: &Value, signatures: &BTreeMap<String, (String, i64)>) -> bool {
    o["threadId"]
        .as_str()
        .and_then(|id| signatures.get(id))
        .is_some_and(|s| o["signature"] == s.0)
}
/// The same source-bound attention projection used by the UI, without its
/// initialization writes or private document/aggregate context. These are leads
/// for investigation, never verified mail facts or permission to act.
pub(crate) fn briefing_attention(c: &Connection) -> Result<Value, String> {
    let a = account(c)?;
    let signatures = thread_signatures(c, &a)?;
    let mut sources = observations(c, &a.id)?;
    for source in &mut sources { source["current"] = json!(current(source, &signatures)); }
    let learned = learning::snapshot(c, &a.id, &signatures)?;
    let memory_enabled = crate::commands::briefing_preferences::use_memory(c)?;
    let mut projected = learning::project(&sources, &learned, chrono::Utc::now().timestamp_millis());
    // Do not expose memory while disabled, or surface the generated suggestion
    // stripped of a correction that could contradict it. Suppression still holds.
    if !memory_enabled { projected.retain(|item| item.get("operatorCorrection").is_none()); }
    let has_more = projected.len() > 10;
    let text = |value: &Value, limit| value.as_str().map(|s| s.chars().take(limit).collect::<String>());
    let items: Vec<Value> = projected.into_iter().take(10).map(|item| {
        json!({
            "threadId": item["threadId"], "sourceSignature": item["signature"],
            "sourceDate": item["timestamp"].as_i64().and_then(chrono::DateTime::<chrono::Utc>::from_timestamp_millis).map(|t| t.to_rfc3339()),
            "generatedSuggestion": {
                "title": text(&item["suggestion"]["title"], 180),
                "why": text(&item["suggestion"]["why"], 500),
                "action": text(&item["suggestion"]["action"], 350)
            },
            "operatorCorrection": item["operatorCorrection"],
            "requiresThreadRead": true
        })
    }).collect();
    Ok(json!({"accountId": a.id, "items": items, "hasMore": has_more,
        "coverage": "Bounded current attention candidates, not a complete inbox review. Generated suggestions require reading the original thread; operatorCorrection is Kevin's statement."}))
}

fn snapshot(c: &Connection) -> Result<Value, String> {
    let a = account(c)?;
    ensure(c, &a.id)?;
    let signatures = thread_signatures(c, &a)?;
    let mut sources = observations(c, &a.id)?;
    for s in &mut sources {
        s["current"] = json!(current(s, &signatures));
    }
    let mut situations = situations(c, &a.id)?;
    for s in &mut situations {
        // Attach only at the UI boundary. Discovery and drafts use situations(),
        // which deliberately does not load private document context.
        let local: Option<String> = c.query_row(
            "SELECT payload_json FROM communication_situation_contexts WHERE account_id=?1 AND situation_id=?2",
            params![a.id,s["id"].as_str()], |r|r.get(0),
        ).optional().map_err(err)?;
        if let Some(local) = local { s["localContext"] = serde_json::from_str(&local).map_err(err)?; }
        s["stale"] = json!(
            s["briefing"]["contextRevision"] != revision(c, &a.id)?
                || s["briefing"]["sourceSignatures"]
                    != engine::source_signatures(&sources, &s["id"], &signatures)
        );
    }
    let latest=c.query_row("SELECT payload_json FROM communication_runs WHERE account_id=?1 AND json_extract(payload_json,'$.graph')=?2 ORDER BY rowid DESC LIMIT 1",params![a.id,GRAPH],|r|r.get::<_,String>(0)).optional().map_err(err)?.map(|s|serde_json::from_str::<Value>(&s).map_err(err)).transpose()?;
    let enabled: bool = c
        .query_row(
            "SELECT enabled FROM communication_situation_state WHERE account_id=?1",
            [&a.id],
            |r| r.get(0),
        )
        .map_err(err)?;
    let mut drafts=rows(c,"SELECT json_set(payload_json,'$.id',id,'$.threadId',thread_id,'$.situationId',situation_id,'$.revision',revision,'$.updatedAt',updated_at) FROM communication_situation_drafts WHERE account_id=?1 ORDER BY updated_at DESC LIMIT 100",&a.id)?;
    for d in &mut drafts {
        d["stale"] = json!(d["threadId"]
            .as_str()
            .and_then(|id| signatures.get(id))
            .is_none_or(|s| d["sourceStamp"] != s.0));
    }
    let background_error: Option<String> = c
        .query_row(
            "SELECT last_error FROM communication_situation_state WHERE account_id=?1",
            [&a.id],
            |r| r.get(0),
        )
        .map_err(err)?;
    let (failures, resume_at) = BACKOFF
        .lock()
        .map(|state| state.for_account(&a.id))
        .unwrap_or((0, 0));
    let understanding = understanding(
        c,
        &a.id,
        failures,
        resume_at,
        chrono::Utc::now().timestamp_millis(),
    )?;
    let learned=learning::snapshot(c,&a.id,&signatures)?;
    Ok(
        json!({"learning":learned,"attention":learning::project(&sources,&learned,chrono::Utc::now().timestamp_millis()),"backgroundError":background_error,"accountId":a.id,"enabled":enabled,"situations":situations,"observations":sources.into_iter().filter(|s|s["relevant"]==true||s["attention"].is_object()).collect::<Vec<_>>(),"updates":updates(c,&a.id)?,"drafts":drafts,"run":latest,"horizonDays":a.horizon_days,"understanding":understanding}),
    )
}
/// When understanding last published, and whether background attempts are
/// backing off. `nextAttemptAt` is the worker's real resume time, reported only
/// while a backoff is in force; nothing here is estimated.
fn understanding(
    c: &Connection,
    id: &str,
    failures: u32,
    resume_at: i64,
    now_ms: i64,
) -> Result<Value, String> {
    let last_success: Option<String> = c
        .query_row("SELECT json_extract(payload_json,'$.finishedAt') FROM communication_runs WHERE account_id=?1 AND json_extract(payload_json,'$.graph')=?2 AND status='completed' ORDER BY rowid DESC LIMIT 1",params![id,GRAPH],|r|r.get(0))
        .optional()
        .map_err(err)?
        .flatten();
    let last_attempt: i64 = c
        .query_row(
            "SELECT last_attempt FROM communication_situation_state WHERE account_id=?1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .map_err(err)?
        .unwrap_or(0);
    let iso = |ms: i64| {
        chrono::DateTime::<chrono::Utc>::from_timestamp_millis(ms).map(|t| t.to_rfc3339())
    };
    let backing_off = failures > 0 && resume_at > now_ms;
    Ok(json!({
        "lastSuccessAt": last_success,
        "lastAttemptAt": if last_attempt > 0 { iso(last_attempt) } else { None },
        "failures": failures,
        "nextAttemptAt": if backing_off { iso(resume_at) } else { None },
    }))
}
/// Polls pass the revision they already hold; an unchanged snapshot comes back
/// as `{unchanged, revision}` so the view neither re-parses nor re-derives it.
#[tauri::command]
pub fn situation_snapshot(db: State<'_, Db>, since: Option<String>) -> Result<Value, String> {
    let value = snapshot(&*db.0.lock().map_err(|_| "database_busy")?)?;
    Ok(with_revision(value, since.as_deref()))
}
fn with_revision(mut value: Value, since: Option<&str>) -> Value {
    let revision = content_fingerprint(&value.to_string());
    if since == Some(revision.as_str()) {
        return json!({"unchanged":true,"revision":revision});
    }
    value["revision"] = json!(revision);
    value
}
#[tauri::command]
pub fn situation_set_background(db: State<'_, Db>, enabled: bool) -> Result<(), String> {
    let c = db.0.lock().map_err(|_| "database_busy")?;
    let a = account(&c)?;
    ensure(&c, &a.id)?;
    c.execute("UPDATE communication_situation_state SET enabled=?2,context_revision=context_revision+1,last_attempt=0 WHERE account_id=?1",params![a.id,enabled]).map_err(err)?;
    Ok(())
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateRequest {
    pub situation_id: String,
    pub text: String,
}
#[tauri::command]
pub fn situation_update(db: State<'_, Db>, request: UpdateRequest) -> Result<(), String> {
    if !super::situation_contract::bounded(&request.text, 12000) {
        return Err("update_requires_1_to_12000_characters".into());
    }
    let mut c = db.0.lock().map_err(|_| "database_busy")?;
    let a = account(&c)?;
    ensure(&c, &a.id)?;
    editable(&c, &a.id, &request.situation_id)?;
    let tx = c.transaction().map_err(err)?;
    tx.execute(
        "INSERT INTO communication_situation_updates VALUES(?1,?2,?3,?4,?5)",
        params![
            a.id,
            crate::commands::delegation::run_id(),
            request.situation_id,
            request.text,
            now()
        ],
    )
    .map_err(err)?;
    changes::record(&tx,&a.id,&request.situation_id,"operator_feedback")?;
    bump(&tx, &a.id)?;
    tx.commit().map_err(err)
}
fn editable(c: &Connection, account: &str, id: &str) -> Result<(), String> {
    let yes:bool=c.query_row("SELECT EXISTS(SELECT 1 FROM communication_situations WHERE account_id=?1 AND id=?2 AND state NOT IN ('dismissed','merged'))",params![account,id],|r|r.get(0)).map_err(err)?;
    if yes {
        Ok(())
    } else {
        Err("situation_unavailable".into())
    }
}
#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Edit {
    Rename,
    Dismiss,
    Restore,
    Merge,
    Close,
}
#[tauri::command]
pub fn situation_edit(
    db: State<'_, Db>,
    id: String,
    action: Edit,
    value: String,
) -> Result<(), String> {
    edit(
        &mut *db.0.lock().map_err(|_| "database_busy")?,
        &id,
        action,
        &value,
    )
}
fn edit(c: &mut Connection, id: &str, action: Edit, value: &str) -> Result<(), String> {
    let a = account(c)?;
    ensure(c, &a.id)?;
    let source = situations(c, &a.id)?
        .into_iter()
        .find(|s| s["id"] == id)
        .ok_or("situation_unavailable")?;
    if source["state"] == "merged" {
        return Err("situation_already_merged".into());
    }
    let frees_slot = matches!(action, Edit::Dismiss | Edit::Close | Edit::Merge);
    let merging=matches!(action,Edit::Merge);
    let tx = c.transaction().map_err(err)?;
    match action {
        Edit::Rename => {
            if !super::situation_contract::bounded(value, 100) {
                return Err("title_requires_1_to_100_characters".into());
            }
            tx.execute("UPDATE communication_situations SET title=?3,updated_at=?4 WHERE account_id=?1 AND id=?2",params![a.id,id,value,now()]).map_err(err)?;
        }
        Edit::Merge => {
            if id == value {
                return Err("cannot_merge_into_itself".into());
            }
            editable(&tx, &a.id, value)?;
            let has_context: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM communication_situation_contexts WHERE account_id=?1 AND situation_id IN (?2,?3))",params![a.id,id,value],|r|r.get(0)).map_err(err)?;
            if has_context { return Err("document_context_merge_requires_review".into()); }
            tx.execute("UPDATE communication_situations SET state='merged',merged_into=?3 WHERE account_id=?1 AND id=?2",params![a.id,id,value]).map_err(err)?;
            for table in [
                "communication_situation_sources",
                "communication_situation_updates",
                "communication_situation_drafts",
            ] {
                tx.execute(&format!("UPDATE {table} SET situation_id=?3 WHERE account_id=?1 AND situation_id=?2"),params![a.id,id,value]).map_err(err)?;
            }
        }
        _ => {
            let state = match action {
                Edit::Dismiss => "dismissed",
                Edit::Close => "closed",
                _ => "active",
            };
            tx.execute("UPDATE communication_situations SET state=?3,updated_at=?4 WHERE account_id=?1 AND id=?2",params![a.id,id,state,now()]).map_err(err)?;
        }
    }
    if frees_slot {
        // Threads deferred at the situation limit are rediscovered once room exists.
        tx.execute("DELETE FROM communication_situation_sources WHERE account_id=?1 AND json_extract(payload_json,'$.deferred') IS NOT NULL",[&a.id]).map_err(err)?;
    }
    changes::record(&tx,&a.id,id,"operator_feedback")?;
    if merging{changes::record(&tx,&a.id,value,"operator_feedback")?;}
    bump(&tx, &a.id)?;
    tx.commit().map_err(err)
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RefreshOutcome { Skipped, Completed }

// Repeating failures would repeat paid calls. Consecutive failures back off
// from five minutes to four hours; any success, manual or background, resets.
// Held in memory only, so a restart retries once. The account the failures
// belong to is recorded with them: another account's snapshot reports none.
#[derive(Debug, Default, PartialEq, Eq)]
struct Backoff {
    account: Option<String>,
    failures: u32,
    resume_at: i64,
}
impl Backoff {
    /// `(failures, resume_at)` as they apply to `id`: zero unless they are its own.
    fn for_account(&self, id: &str) -> (u32, i64) {
        if self.account.as_deref() == Some(id) {
            (self.failures, self.resume_at)
        } else {
            (0, 0)
        }
    }
    fn record(&mut self, account: Option<&str>, result: &Result<RefreshOutcome, String>, now_ms: i64) {
        match result {
            Ok(RefreshOutcome::Skipped) => {}
            Err(e) if crate::commands::analysis_readiness::is_waiting(e) => {}
            Ok(RefreshOutcome::Completed) => *self = Backoff { account: account.map(str::to_string), ..Backoff::default() },
            Err(e) if e != "gmail_not_connected" && e != "database_busy" => {
                // A different account starts its own count.
                let prior = if self.account.as_deref() == account { self.failures } else { 0 };
                let failures = prior.saturating_add(1);
                *self = Backoff {
                    account: account.map(str::to_string),
                    failures,
                    resume_at: now_ms + backoff_ms(failures),
                };
            }
            Err(_) => {}
        }
    }
}
static BACKOFF: Mutex<Backoff> = Mutex::new(Backoff {
    account: None,
    failures: 0,
    resume_at: 0,
});
fn backoff_ms(failures: u32) -> i64 {
    (300_000i64 << failures.saturating_sub(1).min(6)).min(14_400_000)
}
fn record_outcome(db: &Db, started_account: &str, result: &Result<RefreshOutcome, String>) {
    if matches!(result, Ok(RefreshOutcome::Skipped)) { return; }
    if let Ok(c) = db.0.lock() {
        let Ok(a) = account(&c) else { return; };
        if a.id != started_account { return; }
        if ensure(&c, started_account).is_err() { return; }
        let _ = c.execute(
            "UPDATE communication_situation_state SET last_error=?2 WHERE account_id=?1",
            params![started_account, result.as_ref().err()],
        );
    } else { return; }
    if let Ok(mut state) = BACKOFF.lock() {
        state.record(
            Some(started_account),
            result,
            chrono::Utc::now().timestamp_millis(),
        );
    }
}
pub fn start_cadence(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(20)).await;
        loop {
            // Unlike the display, this worker remains active when Communications is not selected.
            let db = app.state::<Db>();
            let active = db.0.lock().ok().and_then(|c| account(&c).ok()).map(|a| a.id);
            let resume_at = BACKOFF.lock().map(|state|
                active.as_deref().map(|id| state.for_account(id).1).unwrap_or(0)).unwrap_or(0);
            if chrono::Utc::now().timestamp_millis() >= resume_at {
                let _ = engine::refresh(&db, false).await;
            }
            tokio::time::sleep(std::time::Duration::from_secs(30)).await;
        }
    });
}

#[cfg(test)]
pub(crate) fn resolve_briefing_fixture(c:&mut Connection,thread:&str,correction:&str)->Result<(),String>{
    let a=account(c)?;let signature=thread_signatures(c,&a)?.get(thread).ok_or("fixture_thread_missing")?.0.clone();
    c.execute("INSERT INTO communication_situation_sources VALUES(?1,?2,?3,NULL,?4,'synthetic')",params![a.id,thread,signature,json!({"threadId":thread,"attention":{"title":"Synthetic bank notice","why":"Fixture review requested","action":"Review","messageId":"m","quote":"Fixture"}}).to_string()]).map_err(err)?;
    learning::change(c,learning::LearningRequest{account_id:a.id.clone(),thread_id:thread.into(),signature:signature.clone(),expected_revision:0,action:"corrected".into(),text:correction.into()})?;
    learning::change(c,learning::LearningRequest{account_id:a.id,thread_id:thread.into(),signature,expected_revision:1,action:"handled".into(),text:String::new()})
}
