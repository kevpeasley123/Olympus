//! Olympus's own tools, offered to an engine over MCP (`docs/OLYMPUS-TOOLS.md`).
//!
//! The runner starts this same executable with `--olympus-tools` and the engine
//! talks to it over stdin/stdout. Every tool here is read-only, and the server
//! enforces that itself: the database is opened read-only and vault access is
//! confined to Markdown files under the vault root. A tool that writes belongs
//! behind the approval gate in the main process, never here.

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OpenFlags};
use serde_json::{json, Value};

pub const FLAG: &str = "--olympus-tools";
pub const SERVER_NAME: &str = "olympus";
const PROTOCOL: &str = "2024-11-05";
const TEXT_LIMIT: usize = 4000;
const NOTE_LIMIT: u64 = 256 * 1024;
/// One part of a note, under `TEXT_LIMIT` so it is returned whole.
const NOTE_PART: usize = 3800;
const LIST_LIMIT: usize = 10;
const THREAD_LIMIT: usize = 20;
const VAULT_SCAN_LIMIT: usize = 5000;
const LEARNED_FOLDER: &str = "09 - System/Learned";

/// The tools an engine may be allowed, as `mcp__olympus__<name>`.
pub const TOOLS: &[&str] = &["search_mail", "read_mail_thread", "recall_memory", "search_vault", "read_vault_note", "list_projects", "recent_activity"];

pub fn qualified(tool: &str) -> String {
    format!("mcp__{SERVER_NAME}__{tool}")
}

fn definitions() -> Value {
    let text = |name: &str, what: &str| json!({"type": "object", "properties": {name: {"type": "string", "description": what}}, "required": [name], "additionalProperties": false});
    json!([
        {"name": "search_mail", "description": "Search Kevin's locally cached Gmail. Returns short excerpts with sender, subject, date and thread id. Read-only.",
         "inputSchema": text("query", "Words to look for in recent mail")},
        {"name": "read_mail_thread", "description": "Read up to 20 cached messages of one thread. Each cleanText body is a bounded page, not necessarily the full message. If nextRead is an object, pass that object as the arguments to continue that message; null means its body is complete. A changed source requires restarting from its first page. Read-only.",
         "inputSchema": {"type":"object","properties":{"thread_id":{"type":"string","description":"A thread id from search_mail or recent_activity"},"message_id":{"type":"string","description":"The exact message id supplied by nextRead"},"from":{"type":"integer","minimum":0,"description":"Body character offset supplied by nextRead"},"expected_fingerprint":{"type":"string","description":"Source revision supplied by nextRead"}},"required":["thread_id"],"additionalProperties":false}},
        {"name": "recall_memory", "description": "Find what Olympus has learned from past conversations. Returns matching source-backed records with their vault file paths. Learned memory is lower authority than Kevin's own notes.",
         "inputSchema": text("query", "The topic to recall")},
        {"name": "search_vault", "description": "Find notes in Kevin's Obsidian vault by words in their name or text. Returns paths and a short excerpt. Read-only.",
         "inputSchema": text("query", "Words to look for")},
        {"name": "read_vault_note", "description": "Read one Markdown note from the vault by its vault-relative path. By default starts at the prose after YAML metadata. Pass from=0 to include metadata. A long note comes in parts: when `nextFrom` is a number, call again with that number as `from`; null means the end. All offsets refer to characters in the original file. Read-only.",
         "inputSchema": {"type": "object", "properties": {"path": {"type": "string", "description": "Vault-relative path ending in .md"}, "from": {"type": "integer", "minimum": 0, "description": "Original-file character offset. Omit to start at prose; use 0 for metadata or nextFrom to continue."}}, "required": ["path"], "additionalProperties": false}},
        {"name": "list_projects", "description": "List the projects on Kevin's Olympus dashboard with their status, vision and recorded next step. Read-only.",
         "inputSchema": {"type": "object", "properties": {}, "additionalProperties": false}},
        {"name": "recent_activity", "description": "What has changed lately across Kevin's mail, ongoing mail situations, vault notes, chats with Olympus and open tasks, with Gmail connection status. mailAttention contains current source-bound attention candidates and thread IDs; investigate these requests before deciding mail is quiet. Generated suggestions are leads, not verified facts. Read the actual thread or note before relying on it. The mail list is one page: mailCoverage reports more results and nextCall arguments. Read-only and bounded, not a complete review.",
         "inputSchema": {"type": "object", "properties": {"days": {"type": "integer", "minimum": 1, "maximum": 14, "description": "How far back to look. Default 3."}, "mailOffset": {"type":"integer","minimum":0,"maximum":1000,"description":"Offset from mailCoverage.nextCall to continue the live mail list. Default zero. Sync may move rows between pages."}, "includeDiagnostics": {"type": "boolean", "description": "Include internal Olympus self-check and approval diagnostics only for an explicit operational investigation. Default false; everyday briefs focus on personal/project context."}}, "additionalProperties": false}}
    ])
}

fn clip(text: &str) -> String {
    if text.chars().count() <= TEXT_LIMIT {
        return text.to_string();
    }
    let mut clipped: String = text.chars().take(TEXT_LIMIT - 1).collect();
    clipped.push('…');
    clipped
}

/// Bounds every string and list in a tool's answer, so one large mail or note
/// cannot crowd out the rest of an engine's working context.
fn bounded(value: Value) -> Value {
    match value {
        Value::String(text) => Value::String(clip(&text)),
        Value::Array(items) => Value::Array(items.into_iter().take(THREAD_LIMIT).map(bounded).collect()),
        Value::Object(fields) => Value::Object(fields.into_iter().map(|(key, value)| (key, bounded(value))).collect()),
        other => other,
    }
}

fn terms(query: &str) -> Vec<String> {
    let mut words: Vec<String> = query
        .split(|c: char| !c.is_alphanumeric())
        .map(str::to_lowercase)
        .filter(|word| word.chars().count() > 2)
        .collect();
    words.sort();
    words.dedup();
    words
}

/// Expose only bounded declared dates, never treating note creation as event time.
fn mail_received_clock(milliseconds: i64) -> Value {
    let Some(utc) = chrono::DateTime::<chrono::Utc>::from_timestamp_millis(milliseconds) else { return Value::Null };
    let local = utc.with_timezone(&chrono::Local);
    json!({"utc":utc.to_rfc3339(),"utcWeekday":utc.format("%A").to_string(),
        "local":local.to_rfc3339(),"localWeekday":local.format("%A").to_string(),
        "meaning":"Provider received timestamp, shown in UTC and this PC's local timezone. Not the time of events or deadlines described in the body."})
}

fn note_provenance(text: &str) -> Value {
    let metadata: Option<serde_yaml::Value> = (note_body(text).len() < text.len())
        .then(|| super::pantheon::split_frontmatter(text)).flatten()
        .filter(|(front, _)| front.len() <= 32_768)
        .and_then(|(front, _)| serde_yaml::from_str(front).ok());
    let date = |key: &str| metadata.as_ref().and_then(|m| m.get(key)).and_then(serde_yaml::Value::as_str)
        .filter(|s| s.len() <= 64 && (chrono::DateTime::parse_from_rfc3339(s).is_ok()
            || (s.len() == 10 && chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d").is_ok())))
        .map(str::to_owned);
    json!({"sourceDate":date("source_date"),"observedAt":date("observed_at"),
        "recordedAt":date("recorded_at"),"reviewedAt":date("reviewed"),
        "meaning":"Dates are metadata declared by the note. Null means unknown or invalid. Recorded/reviewed dates concern the note, not when its described events happened; do not infer event dates from them or the filename."})
}

/// Only complete delimiter lines identify metadata. Unclosed or lookalike
/// prefixes remain prose; returning a slice preserves original-file offsets.
fn note_body(text: &str) -> &str {
    let without_bom = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut lines = without_bom.split_inclusive('\n');
    let Some(first) = lines.next() else { return text };
    if first.trim_end_matches(['\r', '\n']) != "---" { return text }
    let mut offset = text.len() - without_bom.len() + first.len();
    for line in lines {
        offset += line.len();
        if line.trim_end_matches(['\r', '\n']) == "---" { return &text[offset..] }
    }
    text
}

fn excerpt(text: &str, terms: &[String]) -> String {
    let text = note_body(text);
    let lower = text.to_lowercase();
    let at = terms.iter().filter_map(|term| lower.find(term.as_str())).min().unwrap_or(0);
    // `to_lowercase` can change byte lengths; fall back to the start when the offset is not a boundary here.
    let start = if text.is_char_boundary(at) { at } else { 0 };
    let line_start = text[..start].rfind('\n').map_or(0, |index| index + 1);
    text[line_start..].chars().take(240).collect::<String>().trim().replace('\n', " ")
}

fn markdown_files(root: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let mut pending = vec![root.to_path_buf()];
    while let Some(folder) = pending.pop() {
        let Ok(entries) = std::fs::read_dir(&folder) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let hidden = path.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.starts_with('.'));
            if hidden {
                continue;
            }
            if path.is_dir() {
                pending.push(path);
            } else if path.extension().and_then(|ext| ext.to_str()) == Some("md") {
                found.push(path);
                if found.len() >= VAULT_SCAN_LIMIT {
                    return found;
                }
            }
        }
    }
    found
}

fn relative(root: &Path, path: &Path) -> String {
    path.strip_prefix(root).unwrap_or(path).to_string_lossy().replace('\\', "/")
}

/// Notes under `folder` ranked by how many of the query's words they contain.
fn search_notes(root: &Path, folder: &Path, query: &str, whole: bool) -> Result<Value, String> {
    let terms = terms(query);
    if terms.is_empty() {
        return Err("Give at least one word of three letters or more.".into());
    }
    let mut hits: Vec<(usize, String, String)> = markdown_files(folder)
        .into_iter()
        .filter_map(|path| {
            if std::fs::metadata(&path).ok()?.len() > NOTE_LIMIT {
                return None;
            }
            let text = std::fs::read_to_string(&path).ok()?;
            let name = relative(root, &path);
            let haystack = format!("{}\n{}", name.to_lowercase(), text.to_lowercase());
            let score = terms.iter().filter(|term| haystack.contains(term.as_str())).count();
            (score > 0).then(|| (score, name, if whole { clip(&text) } else { excerpt(&text, &terms) }))
        })
        .collect();
    hits.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    let key = if whole { "content" } else { "excerpt" };
    Ok(Value::Array(hits.into_iter().take(LIST_LIMIT).map(|(score, path, text)| json!({"path": path, "matchedWords": score, key: text})).collect()))
}

/// Rows of one query as JSON objects, or a note that this part could not be read. A missing
/// table is ordinary here: the server also runs against databases older than a feature.
fn rows(connection: &Connection, sql: &str, since: &str, fields: &[&str]) -> Value {
    let read = || -> rusqlite::Result<Vec<Value>> {
        let mut statement = connection.prepare(sql)?;
        let found = statement
            .query_map([since], |row| {
                let mut entry = serde_json::Map::new();
                for (index, field) in fields.iter().enumerate() {
                    let value: Option<String> = row.get::<_, Option<rusqlite::types::Value>>(index)?.map(|value| match value {
                        rusqlite::types::Value::Text(text) => text,
                        rusqlite::types::Value::Integer(number) => number.to_string(),
                        rusqlite::types::Value::Real(number) => number.to_string(),
                        _ => String::new(),
                    });
                    entry.insert((*field).into(), value.map_or(Value::Null, |text| Value::String(text.chars().take(240).collect())));
                }
                Ok(Value::Object(entry))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(found)
    };
    read().map(Value::Array).unwrap_or_else(|_| json!({"unavailable": true}))
}

/// What Kevin chose for email analysis and when it last produced anything, so a
/// brief never asks him to go and look at a setting Olympus can see itself.
fn email_analysis(connection: &Connection) -> Value {
    let route: Option<String> = connection.query_row("SELECT value FROM settings WHERE key = 'email.analysis.provider.v1'", [], |r| r.get(0)).ok();
    let last: Option<String> = connection.query_row("SELECT max(updated_at) FROM communication_situations", [], |r| r.get(0)).ok().flatten();
    json!({
        "chosenRoute": match route.as_deref() { Some("claude-code") => "Claude subscription", Some("codex") => "Codex subscription", Some("ollama") => "local model", _ => "not chosen in the app" },
        "lastSituationUpdate": last.map(Value::String).unwrap_or_else(|| json!("never")),
    })
}

/// What changed in the last `days` days, as pointers into the other tools. Counts and
/// dates come from the stores themselves; nothing here is summarised or judged.
fn recent_activity(connection: &Connection, vault: Option<&Path>, days: i64, include_diagnostics: bool, mail_offset: usize) -> Value {
    let since = format!("-{days} days");
    let connection_state = rows(
        connection,
        "SELECT status, last_success, last_error, (SELECT strftime('%Y-%m-%dT%H:%M:%SZ', max(internal_date) / 1000, 'unixepoch') FROM gmail_messages WHERE available = 1) \
         FROM gmail_accounts WHERE ?1 IS NOT NULL LIMIT 1",
        &since,
        &["status", "lastSuccessfulSync", "lastError", "newestCachedMessage"],
    );
    let mut mail = rows(
        connection,
        &format!("SELECT thread_id, json_extract(snapshot_json, '$.sender'), json_extract(snapshot_json, '$.subject'), strftime('%Y-%m-%dT%H:%M:%SZ', internal_date / 1000, 'unixepoch') \
         FROM gmail_messages WHERE available = 1 AND in_scope = 1 AND internal_date >= CAST(strftime('%s', 'now', ?1) AS INTEGER) * 1000 \
           AND coalesce(json_extract(snapshot_json, '$.labels'), '') NOT LIKE '%CATEGORY_PROMOTIONS%' \
         ORDER BY internal_date DESC, id DESC LIMIT 16 OFFSET {}", mail_offset.min(1000)),
        &since,
        &["threadId", "from", "subject", "receivedAt"],
    );
    let mail_coverage = if let Some(messages) = mail.as_array_mut() {
        let has_more = messages.len() > 15;
        messages.truncate(15);
        let next_offset = mail_offset.min(1000) + messages.len();
        json!({"offset":mail_offset.min(1000),"returned":messages.len(),"hasMore":has_more,
            "nextCall":if has_more && next_offset <= 1000 {json!({"days":days,"mailOffset":next_offset})} else {Value::Null},
            "limitReached":has_more && next_offset > 1000,
            "coverage":"One page of cached non-promotional messages, possibly several in one thread. Sync may move rows between live pages. Read original threads before using their contents."})
    } else { json!({"unavailable":true}) };
    let situations = rows(
        connection,
        "SELECT title, state, updated_at FROM communication_situations WHERE state IN ('active', 'emerging') AND ?1 IS NOT NULL ORDER BY updated_at DESC LIMIT 10",
        &since,
        &["title", "state", "updatedAt"],
    );
    let chats = rows(
        connection,
        "SELECT title, summary, updated_at FROM conversations WHERE title <> '' AND updated_at >= datetime('now', ?1) ORDER BY updated_at DESC LIMIT 8",
        &since,
        &["title", "summary", "updatedAt"],
    );
    let tasks = rows(
        connection,
        "SELECT title, state, priority, intent, due_date, updated_at FROM organizer_tasks WHERE state NOT IN ('done', 'completed', 'cancelled', 'archived') AND ?1 IS NOT NULL ORDER BY updated_at DESC LIMIT 10",
        &since,
        &["title", "state", "priority", "intent", "dueDate", "updatedAt"],
    );
    let notes = vault.filter(|root| root.is_dir()).map_or(json!({"unavailable": true}), |root| {
        let cutoff = std::time::SystemTime::now() - std::time::Duration::from_secs(days as u64 * 86_400);
        let mut changed: Vec<(std::time::SystemTime, String)> = markdown_files(root)
            .into_iter()
            .filter_map(|path| {
                let modified = std::fs::metadata(&path).ok()?.modified().ok()?;
                (modified >= cutoff).then(|| (modified, relative(root, &path)))
            })
            .collect();
        changed.sort_by(|a, b| b.0.cmp(&a.0));
        // Learned records are written by a background pass after every chat; listing each would bury the notes Kevin or an agent wrote on purpose.
        let learned = changed.iter().filter(|(_, path)| path.replace('\\', "/").starts_with(LEARNED_FOLDER)).count();
        let listed: Vec<Value> = changed
            .iter()
            .filter(|(_, path)| !path.replace('\\', "/").starts_with(LEARNED_FOLDER))
            .take(20)
            .map(|(modified, path)| json!({"path": path, "modifiedAt": chrono::DateTime::<chrono::Utc>::from(*modified).format("%Y-%m-%dT%H:%M:%SZ").to_string()}))
            .collect();
        json!({"changed": listed, "learnedRecordsChanged": learned})
    });
    json!({
        "now": chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string(),
        "lookedBackDays": days,
        // The copy of Olympus answering this call, so a note that says "not installed yet" can be checked against what is running.
        "thisOlympus": {"version": env!("CARGO_PKG_VERSION"), "build": if cfg!(debug_assertions) { "development build" } else { "installed release" }, "emailAnalysis": email_analysis(connection), "selfCheck": if include_diagnostics { super::schedules::findings_for_brief(connection) } else { Value::Null }},
        "gmailConnection": connection_state,
        "mail": mail,
        "mailCoverage": mail_coverage,
        "mailAttention": super::gmail::situations::briefing_attention(connection).unwrap_or_else(|_| json!({"unavailable": true})),
        "mailSituations": situations,
        "vaultNotes": notes,
        "chatsWithOlympus": chats,
        "openTasks": tasks,
    })
}

/// A Markdown file inside the vault, or a refusal. Symlinks and `..` cannot leave the root.
fn vault_note(root: &Path, requested: &str) -> Result<PathBuf, String> {
    let requested = requested.trim().trim_start_matches(['/', '\\']);
    if requested.is_empty() || Path::new(requested).is_absolute() || !requested.to_lowercase().ends_with(".md") {
        return Err("Give a vault-relative path to a Markdown note.".into());
    }
    let root = root.canonicalize().map_err(|_| "The vault is unavailable.".to_string())?;
    let path = root.join(requested).canonicalize().map_err(|_| "No note at that path.".to_string())?;
    let hidden = path.strip_prefix(&root).ok().is_some_and(|inside| {
        inside.components().any(|part| part.as_os_str().to_string_lossy().starts_with('.'))
    });
    if !path.starts_with(&root) || hidden || !path.is_file() {
        return Err("That path is outside the readable vault.".into());
    }
    if std::fs::metadata(&path).map_err(|_| "No note at that path.".to_string())?.len() > NOTE_LIMIT {
        return Err("That note is too large to read through this tool.".into());
    }
    Ok(path)
}

fn argument<'a>(arguments: &'a Value, name: &str) -> Result<&'a str, String> {
    arguments.get(name).and_then(Value::as_str).map(str::trim).filter(|text| !text.is_empty()).ok_or_else(|| format!("Missing `{name}`."))
}

pub fn call(connection: &Connection, vault: Option<&Path>, tool: &str, arguments: &Value) -> Result<Value, String> {
    call_within(connection, vault, None, tool, arguments)
}

/// `allow` narrows the server to one skill's tools: it neither lists nor runs any other.
fn permitted(allow: Option<&[String]>, tool: &str) -> bool {
    allow.is_none_or(|allowed| allowed.iter().any(|name| name == tool))
}

pub fn call_within(connection: &Connection, vault: Option<&Path>, allow: Option<&[String]>, tool: &str, arguments: &Value) -> Result<Value, String> {
    if !permitted(allow, tool) {
        return Err(format!("Unknown tool `{tool}`."));
    }
    let vault_root = || vault.filter(|root| root.is_dir()).ok_or_else(|| "The vault is unavailable.".to_string());
    let answer = match tool {
        "search_mail" => {
            let query: String = argument(arguments, "query")?.chars().take(500).collect();
            let found = super::gmail::store::search(connection, &query, true)?;
            serde_json::to_value(found.into_iter().take(LIST_LIMIT).collect::<Vec<_>>()).map_err(|error| error.to_string())?
        }
        "read_mail_thread" => {
            let account = super::gmail::store::account(connection)?.filter(|account| account.enabled).ok_or("Gmail is not connected.")?;
            let thread_id = argument(arguments, "thread_id")?;
            let selected = arguments.get("message_id").map(|_| argument(arguments,"message_id")).transpose()?;
            let from = arguments.get("from").map(|value| value.as_u64().and_then(|n| usize::try_from(n).ok()).ok_or("Invalid body character offset.")).transpose()?.unwrap_or(0);
            let expected = arguments.get("expected_fingerprint").map(|_| argument(arguments,"expected_fingerprint")).transpose()?;
            if (from > 0 || expected.is_some()) && selected.is_none() {
                return Err("A body continuation needs its message_id from nextRead.".into());
            }
            if from > 0 && expected.is_none() {
                return Err("A body continuation needs its expected_fingerprint from nextRead.".into());
            }
            let messages = super::gmail::store::thread_messages(connection, &account.id, thread_id, THREAD_LIMIT)?;
            let mut pages = Vec::new();
            for mut mail in messages.into_iter().filter(|mail| selected.is_none_or(|id| mail.id == id)) {
                if expected.is_some_and(|revision| revision != mail.fingerprint) {
                    return Err("The message changed. Restart its first page before continuing.".into());
                }
                let body = if mail.clean_text.is_empty() { &mail.canonical_text } else { &mail.clean_text };
                let total = body.chars().count();
                if from > total { return Err("The body offset is past the end of this message.".into()); }
                let part: String = body.chars().skip(from).take(NOTE_PART).collect();
                let end = from + part.chars().count();
                let next = if end < total { json!({"thread_id":thread_id,"message_id":mail.id,"from":end,"expected_fingerprint":mail.fingerprint}) } else { Value::Null };
                mail.clean_text = part;
                // This projection has one readable body; the cached source is untouched.
                mail.canonical_text.clear();
                let received_clock = mail_received_clock(mail.internal_date);
                let mut page = serde_json::to_value(mail).map_err(|error| error.to_string())?;
                page.as_object_mut().unwrap().remove("canonicalText");
                page["receivedClock"] = received_clock;
                page["bodyFrom"] = json!(from);
                page["bodyTotalChars"] = json!(total);
                page["nextRead"] = next;
                pages.push(page);
            }
            if selected.is_some() && pages.is_empty() {
                return Err("That message is not in this retained, bounded thread view.".into());
            }
            Value::Array(pages)
        }
        "recall_memory" => {
            let root = vault_root()?;
            search_notes(root, &root.join(LEARNED_FOLDER), argument(arguments, "query")?, true)?
        }
        "search_vault" => {
            let root = vault_root()?;
            search_notes(root, root, argument(arguments, "query")?, false)?
        }
        "read_vault_note" => {
            let root = vault_root()?;
            let path = vault_note(root, argument(arguments, "path")?)?;
            let content = std::fs::read_to_string(&path).map_err(|_| "That note could not be read.".to_string())?;
            // One part per call, short enough that `bounded` never cuts it: a reader told
            // where the note ends cannot mistake a part for the whole.
            let total = content.chars().count();
            let body_from = content[..content.len() - note_body(&content).len()].chars().count();
            let from = arguments.get("from").and_then(Value::as_u64).map_or(body_from, |from| from as usize).min(total);
            let part: String = content.chars().skip(from).take(NOTE_PART).collect();
            let end = from + part.chars().count();
            // Absolute character offsets include YAML. Expose the prose
            // boundary separately so a complete body isn't marked partial.
            // Byte-exact revisions matter here: normalization shifts offsets.
            use sha2::{Digest, Sha256};
            json!({
                "path": relative(&root.canonicalize().unwrap_or_else(|_| root.to_path_buf()), &path),
                "content": part, "provenance":note_provenance(&content),
                "from": from, "proseFrom": body_from, "totalChars": total,
                "noteRevision": format!("{:x}", Sha256::digest(content.as_bytes())),
                "nextFrom": if end < total { json!(end) } else { Value::Null }
            })
        }
        "list_projects" => {
            let members = super::project_registry::list(connection).map_err(|error| error.to_string())?;
            Value::Array(
                members
                    .into_iter()
                    .filter(|member| member.visibility != "removed")
                    .map(|member| serde_json::to_value(member.project).unwrap_or(Value::Null))
                    .collect(),
            )
        }
        "recent_activity" => recent_activity(connection, vault, arguments.get("days").and_then(Value::as_i64).unwrap_or(3).clamp(1, 14), arguments.get("includeDiagnostics").and_then(Value::as_bool).unwrap_or(false), arguments.get("mailOffset").and_then(Value::as_u64).unwrap_or(0).min(1000) as usize),
        _ => return Err(format!("Unknown tool `{tool}`.")),
    };
    Ok(bounded(answer))
}

/// Answers one JSON-RPC message. Notifications get no answer.
pub fn handle(connection: &Connection, vault: Option<&Path>, message: &Value) -> Option<Value> {
    handle_within(connection, vault, None, message)
}

pub fn handle_within(connection: &Connection, vault: Option<&Path>, allow: Option<&[String]>, message: &Value) -> Option<Value> {
    let id = message.get("id").cloned()?;
    let reply = |result: Value| Some(json!({"jsonrpc": "2.0", "id": id, "result": result}));
    match message.get("method").and_then(Value::as_str).unwrap_or("") {
        "initialize" => reply(json!({
            "protocolVersion": message.pointer("/params/protocolVersion").and_then(Value::as_str).unwrap_or(PROTOCOL),
            "capabilities": {"tools": {}},
            "serverInfo": {"name": SERVER_NAME, "version": env!("CARGO_PKG_VERSION")}
        })),
        "ping" => reply(json!({})),
        "tools/list" => {
            let listed: Vec<Value> = definitions().as_array().into_iter().flatten().filter(|tool| permitted(allow, tool["name"].as_str().unwrap_or(""))).cloned().collect();
            reply(json!({"tools": listed}))
        }
        "tools/call" => {
            let tool = message.pointer("/params/name").and_then(Value::as_str).unwrap_or("");
            let arguments = message.pointer("/params/arguments").cloned().unwrap_or(json!({}));
            let (text, failed) = match call_within(connection, vault, allow, tool, &arguments) {
                Ok(answer) => (answer.to_string(), false),
                Err(error) => (error, true),
            };
            reply(json!({"content": [{"type": "text", "text": text}], "isError": failed}))
        }
        method => Some(json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32601, "message": format!("Method not found: {method}")}})),
    }
}

pub fn open_read_only(database: &Path) -> Result<Connection, String> {
    Connection::open_with_flags(database, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)
        .map_err(|_| "The Olympus database is unavailable.".to_string())
}

fn serve(database: &Path, vault: Option<&Path>, allow: Option<&[String]>) -> Result<(), String> {
    let connection = open_read_only(database)?;
    let mut output = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let Ok(message) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(answer) = handle_within(&connection, vault, allow, &message) {
            writeln!(output, "{answer}").and_then(|_| output.flush()).map_err(|_| "The engine closed the connection.".to_string())?;
        }
    }
    Ok(())
}

pub struct Launch {
    pub database: PathBuf,
    pub vault: Option<PathBuf>,
    /// The only tools to offer, or every tool when absent.
    pub allow: Option<Vec<String>>,
}

/// `--olympus-tools --db <file> [--vault <folder>] [--allow a,b]`, or `None` for a normal start.
pub fn parse_arguments(arguments: &[String]) -> Option<Result<Launch, String>> {
    if arguments.first().map(String::as_str) != Some(FLAG) {
        return None;
    }
    let value = |name: &str| arguments.iter().position(|a| a == name).and_then(|index| arguments.get(index + 1)).map(PathBuf::from);
    Some(match value("--db") {
        Some(database) => Ok(Launch {
            database,
            vault: value("--vault"),
            allow: value("--allow").map(|names| names.to_string_lossy().split(',').map(str::trim).filter(|name| !name.is_empty()).map(str::to_string).collect()),
        }),
        None => Err("--olympus-tools needs --db <file>.".into()),
    })
}

/// Runs the tool server when asked to and returns its exit code; `None` means start the app.
pub fn run_if_requested() -> Option<i32> {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    Some(match parse_arguments(&arguments)? {
        Ok(launch) => match serve(&launch.database, launch.vault.as_deref(), launch.allow.as_deref()) {
            Ok(()) => 0,
            Err(error) => {
                eprintln!("{error}");
                1
            }
        },
        Err(error) => {
            eprintln!("{error}");
            2
        }
    })
}

/// The MCP configuration that points an engine at this server.
pub fn mcp_config(executable: &Path, database: &Path, vault: Option<&Path>, allow: &[&str]) -> Value {
    let mut arguments = vec![FLAG.to_string(), "--db".into(), database.to_string_lossy().into_owned()];
    if !allow.is_empty() {
        arguments.extend(["--allow".into(), allow.join(",")]);
    }
    if let Some(vault) = vault {
        arguments.extend(["--vault".into(), vault.to_string_lossy().into_owned()]);
    }
    json!({"mcpServers": {SERVER_NAME: {"type": "stdio", "command": executable.to_string_lossy(), "args": arguments}}})
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Scratch(PathBuf);
    impl Scratch {
        fn new(label: &str) -> Self {
            let path = std::env::temp_dir().join(format!("olympus-tools-{label}-{}-{}", std::process::id(), chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
        fn write(&self, relative: &str, text: &str) {
            let path = self.0.join(relative);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
    }
    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn memory_db() -> Connection {
        let connection = Connection::open_in_memory().unwrap();
        connection.execute_batch(crate::commands::migrations::TEST_SCHEMA).unwrap();
        connection
    }

    fn rpc(connection: &Connection, vault: Option<&Path>, method: &str, params: Value) -> Value {
        handle(connection, vault, &json!({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})).unwrap()
    }

    fn tool(connection: &Connection, vault: Option<&Path>, name: &str, arguments: Value) -> (Value, bool) {
        let answer = rpc(connection, vault, "tools/call", json!({"name": name, "arguments": arguments}));
        let text = answer.pointer("/result/content/0/text").and_then(Value::as_str).unwrap().to_string();
        let failed = answer.pointer("/result/isError").and_then(Value::as_bool).unwrap();
        (serde_json::from_str(&text).unwrap_or(Value::String(text)), failed)
    }

    #[test]
    fn the_handshake_lists_exactly_the_declared_tools() {
        let connection = memory_db();
        let hello = rpc(&connection, None, "initialize", json!({"protocolVersion": "2025-06-18"}));
        assert_eq!(hello.pointer("/result/protocolVersion").unwrap(), "2025-06-18");
        assert_eq!(hello.pointer("/result/serverInfo/name").unwrap(), SERVER_NAME);
        let listed = rpc(&connection, None, "tools/list", json!({}));
        let names: Vec<&str> = listed.pointer("/result/tools").unwrap().as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert_eq!(names, TOOLS);
        assert!(handle(&connection, None, &json!({"jsonrpc": "2.0", "method": "notifications/initialized"})).is_none());
        assert_eq!(rpc(&connection, None, "resources/list", json!({})).pointer("/error/code").unwrap(), -32601);
        assert_eq!(qualified("search_mail"), "mcp__olympus__search_mail");
    }

    #[test]
    fn memory_recall_returns_learned_records_with_their_paths() {
        let vault = Scratch::new("recall");
        vault.write("09 - System/Learned/aaa.md", "Kevin prefers concise conversational briefings: what changed, why it matters, whether to act.");
        vault.write("09 - System/Learned/bbb.md", "A suggestion counts as a decision only when Kevin explicitly adopts it.");
        vault.write("09 - System/Learned/.receipts/r.json", "{\"briefings\":true}");
        vault.write("01 - Projects/Olympus.md", "briefings are discussed here too");
        let connection = memory_db();

        let (found, failed) = tool(&connection, Some(&vault.0), "recall_memory", json!({"query": "conversational briefings"}));
        assert!(!failed);
        let found = found.as_array().unwrap();
        assert_eq!(found.len(), 1, "only learned records, never receipts or other notes");
        assert_eq!(found[0]["path"], "09 - System/Learned/aaa.md");
        assert!(found[0]["content"].as_str().unwrap().contains("what changed"));

        let (everywhere, _) = tool(&connection, Some(&vault.0), "search_vault", json!({"query": "briefings"}));
        let paths: Vec<&str> = everywhere.as_array().unwrap().iter().map(|hit| hit["path"].as_str().unwrap()).collect();
        assert_eq!(paths, ["01 - Projects/Olympus.md", "09 - System/Learned/aaa.md"]);

        let (none, failed) = tool(&connection, Some(&vault.0), "recall_memory", json!({"query": "zz"}));
        assert!(failed && none.as_str().unwrap().contains("three letters"));
        let (missing, failed) = tool(&connection, None, "recall_memory", json!({"query": "briefings"}));
        assert!(failed && missing.as_str().unwrap().contains("vault is unavailable"));
    }

    #[test]
    fn note_reads_start_at_prose_without_losing_raw_pagination() {
        let vault = Scratch::new("body-first");
        let connection = memory_db();
        let header = format!("\u{feff}---\r\ntitle: Orientation\r\nprovenance: {}\r\n---\r\n", "é".repeat(4500));
        let body = format!("# Current state\nThe garden needs a watering plan.\n{}", "栽".repeat(4100));
        let original = format!("{header}{body}");
        vault.write("project.md", &original);
        let (first, failed) = tool(&connection, Some(&vault.0), "read_vault_note", json!({"path":"project.md"}));
        assert!(!failed);
        assert!(first["content"].as_str().unwrap().starts_with("# Current state"), "metadata must not consume the first content page");
        assert_eq!(first["from"], header.chars().count());
        let (next, failed) = tool(&connection, Some(&vault.0), "read_vault_note", json!({"path":"project.md","from":first["nextFrom"]}));
        assert!(!failed && next["nextFrom"].is_null());
        assert_eq!(format!("{}{}",first["content"].as_str().unwrap(),next["content"].as_str().unwrap()),body);
        let mut raw = String::new();
        let mut from = json!(0);
        while !from.is_null() {
            let (part, failed) = tool(&connection, Some(&vault.0), "read_vault_note", json!({"path":"project.md","from":from}));
            assert!(!failed);
            raw.push_str(part["content"].as_str().unwrap());
            from = part["nextFrom"].clone();
        }
        assert_eq!(raw, original, "explicit raw offsets retain all metadata and Unicode");
        let (hits, failed) = tool(&connection, Some(&vault.0), "search_vault", json!({"query":"Orientation watering"}));
        assert!(!failed && hits[0]["excerpt"].as_str().unwrap().contains("watering plan"), "search excerpts should show matching prose rather than the metadata title");
    }

    #[test]
    fn note_reads_expose_provenance_without_inventing_event_dates() {
        let vault=Scratch::new("note-dates");
        let c=memory_db();
        vault.write("note.md","---\nrecorded_at: '2026-12-10T06:04:32+00:00'\nobserved_at: null\nsource_date: '2026-12-09'\nreviewed: 'not-a-date'\n---\n# An experience\nKevin liked it.");
        let (note,failed)=tool(&c,Some(&vault.0),"read_vault_note",json!({"path":"note.md"}));
        assert!(!failed);
        assert!(note["content"].as_str().unwrap().starts_with("# An experience"));
        assert_eq!(note["from"],note["proseFrom"]);
        assert!(note["proseFrom"].as_u64().unwrap()>0 && note["nextFrom"].is_null());
        assert_eq!(note["noteRevision"].as_str().unwrap().len(),64);
        assert_eq!(note["provenance"]["recordedAt"],"2026-12-10T06:04:32+00:00");
        assert_eq!(note["provenance"]["sourceDate"],"2026-12-09");
        assert!(note["provenance"]["observedAt"].is_null());
        assert!(note["provenance"]["reviewedAt"].is_null());
        vault.write("2026-12-09-legacy.md","# Undated observation\nNo metadata.");
        let (legacy,failed)=tool(&c,Some(&vault.0),"read_vault_note",json!({"path":"2026-12-09-legacy.md"}));
        assert!(!failed && legacy["provenance"]["recordedAt"].is_null() && legacy["provenance"]["sourceDate"].is_null());
    }

    #[test]
    fn note_reads_preserve_prose_with_non_frontmatter_delimiters() {
        let vault = Scratch::new("prose-delimiters");
        let connection = memory_db();
        for text in ["---heading\nImportant project state\n---\nNext section",
                     "----\nImportant project state\n---\nNext section",
                     "---\nImportant project state\n---heading\nNext section",
                     "---\nImportant project state without closing metadata"] {
            vault.write("project.md", text);
            let (part, failed) = tool(&connection, Some(&vault.0), "read_vault_note", json!({"path":"project.md"}));
            assert!(!failed);
            assert_eq!(part["content"], text);
            assert_eq!(part["from"], 0);
            assert!(excerpt(text, &["important".to_owned()]).contains("Important project state"));
        }
    }

    #[test]
    fn a_note_read_cannot_leave_the_vault() {
        let outside = Scratch::new("outside");
        outside.write("secret.md", "outside the vault");
        outside.write("vault/01 - Projects/Olympus.md", "# Olympus\nvision");
        outside.write("vault/.obsidian/workspace.md", "hidden");
        outside.write("vault/notes.txt", "not markdown");
        let vault = outside.0.join("vault");
        let connection = memory_db();

        let (note, failed) = tool(&connection, Some(&vault), "read_vault_note", json!({"path": "01 - Projects/Olympus.md"}));
        assert!(!failed);
        assert_eq!(note["path"], "01 - Projects/Olympus.md");
        assert!(note["content"].as_str().unwrap().contains("vision"));
        assert_eq!((&note["from"], &note["nextFrom"]), (&json!(0), &Value::Null), "a short note is whole and says so");

        let long: String = (0..9000).map(|i| char::from(b'a' + (i % 26) as u8)).collect();
        std::fs::write(vault.join("01 - Projects/Long.md"), &long).unwrap();
        let mut read = String::new();
        let mut from = json!(0);
        let mut parts = 0;
        while !from.is_null() {
            let (part, failed) = tool(&connection, Some(&vault), "read_vault_note", json!({"path": "01 - Projects/Long.md", "from": from}));
            assert!(!failed && part["totalChars"] == 9000 && !part["content"].as_str().unwrap().ends_with('…'), "a part is never silently cut");
            read.push_str(part["content"].as_str().unwrap());
            from = part["nextFrom"].clone();
            parts += 1;
        }
        assert_eq!((read, parts), (long, 3), "the parts join into the whole note");
        let (past, failed) = tool(&connection, Some(&vault), "read_vault_note", json!({"path": "01 - Projects/Long.md", "from": 99999}));
        assert!(!failed && past["content"] == "" && past["nextFrom"].is_null());

        for path in ["../secret.md", "01 - Projects/../../secret.md", ".obsidian/workspace.md", "notes.txt", "missing.md", ""] {
            let (_, failed) = tool(&connection, Some(&vault), "read_vault_note", json!({"path": path}));
            assert!(failed, "{path} must be refused");
        }
        let absolute = outside.0.join("secret.md").to_string_lossy().into_owned();
        assert!(tool(&connection, Some(&vault), "read_vault_note", json!({"path": absolute})).1);
    }

    #[test]
    fn the_database_is_opened_read_only_and_tools_still_answer() {
        let scratch = Scratch::new("db");
        let file = scratch.0.join("olympus.sqlite");
        Connection::open(&file).unwrap().execute_batch(crate::commands::migrations::TEST_SCHEMA).unwrap();
        let connection = open_read_only(&file).unwrap();
        assert!(connection.execute("CREATE TABLE forbidden (x)", []).is_err(), "the tool server cannot write");

        let (projects, failed) = tool(&connection, None, "list_projects", json!({}));
        assert!(!failed && projects.as_array().is_some());
        let (mail, failed) = tool(&connection, None, "search_mail", json!({"query": "invoice shipment"}));
        assert!(!failed, "a mail search must not need to write: {mail}");
        assert_eq!(mail.as_array().map(Vec::len), Some(0));
        let (thread, failed) = tool(&connection, None, "read_mail_thread", json!({"thread_id": "t1"}));
        assert!(failed && thread.as_str().unwrap().contains("not connected"));
        let (unknown, failed) = tool(&connection, None, "send_mail", json!({}));
        assert!(failed && unknown.as_str().unwrap().contains("Unknown tool"));
    }

    #[test]
    fn long_mail_bodies_are_readable_in_lossless_revision_bound_pages() {
        let c = memory_db();
        super::super::gmail::store::connect(&c,"fixture","reader@example.invalid",30).unwrap();
        let body = format!("{}\nA useful idea after the old cutoff.\n{}", "é🦉".repeat(2300), "Later context. ".repeat(400));
        let time = chrono::Utc::now().timestamp_millis() - 1000;
        let mail = json!({"provider":"gmail","accountId":"fixture","id":"long","threadId":"thread","historyId":"1","sender":"Writer","recipients":"reader@example.invalid","cc":"","subject":"Research newsletter","internalDate":time,"rfcMessageId":"","inReplyTo":"","references":"","labels":["INBOX"],"canonicalText":body,"cleanText":body,"snippet":"Research","attachments":[],"retrievedAt":"now","bodyStatus":"text_available","fingerprint":"revision-one"});
        c.execute("INSERT INTO gmail_messages VALUES('fixture','long','thread',?1,1,1,'revision-one',?2)",rusqlite::params![time,mail.to_string()]).unwrap();
        let (first, failed) = tool(&c,None,"read_mail_thread",json!({"thread_id":"thread"}));
        assert!(!failed);
        assert!(first[0]["nextRead"].is_object(), "a clipped mail needs an explicit continuation");
        assert!(first[0]["receivedClock"]["utcWeekday"].is_string(), "source timestamps must expose calendar weekdays, not require model arithmetic");
        let clock = chrono::DateTime::parse_from_rfc3339(first[0]["receivedClock"]["local"].as_str().unwrap()).unwrap();
        assert_eq!(clock.timestamp_millis(),time);
        assert_eq!(first[0]["receivedClock"]["localWeekday"],clock.format("%A").to_string());
        let mut whole = first[0]["cleanText"].as_str().unwrap().to_string();
        let mut next = first[0]["nextRead"].clone();
        while !next.is_null() {
            let (page, failed) = tool(&c,None,"read_mail_thread",next);
            assert!(!failed, "{page}");
            assert!(page[0].get("canonicalText").is_none(), "do not duplicate the body in each result");
            assert!(page[0]["cleanText"].as_str().unwrap().chars().count() <= NOTE_PART);
            whole.push_str(page[0]["cleanText"].as_str().unwrap());
            next=page[0]["nextRead"].clone();
        }
        assert_eq!(whole,body);
        let mut stale=first[0]["nextRead"].clone();
        stale["expected_fingerprint"]=json!("old-revision");
        assert!(tool(&c,None,"read_mail_thread",stale).1);
        assert!(tool(&c,None,"read_mail_thread",json!({"thread_id":"thread","from":3800})).1);
        assert!(tool(&c,None,"read_mail_thread",json!({"thread_id":"different","message_id":"long"})).1);
        c.execute("UPDATE gmail_messages SET in_scope=0 WHERE id='long'",[]).unwrap();
        assert!(tool(&c,None,"read_mail_thread",first[0]["nextRead"].clone()).1, "pagination must preserve retention scope");
    }

    #[test]
    fn mail_received_clock_preserves_calendar_year_and_rejects_invalid_instants() {
        let instant = chrono::DateTime::parse_from_rfc3339("2026-12-09T15:30:00Z").unwrap();
        let clock = mail_received_clock(instant.timestamp_millis());
        assert_eq!(clock["utcWeekday"],"Wednesday");
        assert_eq!(clock["utc"],"2026-12-09T15:30:00+00:00");
        assert!(mail_received_clock(i64::MAX).is_null());
        assert!(mail_received_clock(i64::MIN).is_null());
    }

    #[test]
    fn answers_are_bounded_and_launch_arguments_are_explicit() {
        let long = bounded(json!({"body": "x".repeat(TEXT_LIMIT * 2), "items": (0..100).collect::<Vec<_>>()}));
        assert_eq!(long["body"].as_str().unwrap().chars().count(), TEXT_LIMIT);
        assert_eq!(long["items"].as_array().unwrap().len(), THREAD_LIMIT);

        let args = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert!(parse_arguments(&args(&[])).is_none());
        assert!(parse_arguments(&args(&["--other"])).is_none());
        assert!(parse_arguments(&args(&[FLAG])).unwrap().is_err());
        let launch = parse_arguments(&args(&[FLAG, "--db", "a.sqlite", "--vault", "v"])).unwrap().unwrap();
        assert_eq!((launch.database, launch.vault, launch.allow), (PathBuf::from("a.sqlite"), Some(PathBuf::from("v")), None));
        let narrowed = parse_arguments(&args(&[FLAG, "--db", "a.sqlite", "--allow", "search_mail, recall_memory,"])).unwrap().unwrap();
        assert_eq!(narrowed.allow, Some(vec!["search_mail".to_string(), "recall_memory".to_string()]));

        let config = mcp_config(Path::new("olympus.exe"), Path::new("a.sqlite"), None, &[]);
        assert_eq!(config.pointer("/mcpServers/olympus/args").unwrap(), &json!([FLAG, "--db", "a.sqlite"]));
        let config = mcp_config(Path::new("olympus.exe"), Path::new("a.sqlite"), None, &["search_mail", "list_projects"]);
        assert_eq!(config.pointer("/mcpServers/olympus/args").unwrap(), &json!([FLAG, "--db", "a.sqlite", "--allow", "search_mail,list_projects"]));
    }

    #[test]
    fn recent_mail_discovery_reports_and_exposes_remaining_pages() {
        let c=memory_db();
        super::super::gmail::store::connect(&c,"fixture","reader@example.invalid",30).unwrap();
        let time=chrono::Utc::now().timestamp_millis()-1000;
        for i in 0..22 {
            let id=format!("mail-{i:02}");
            let snapshot=json!({"sender":"Writer","subject":format!("Subject {i}"),"labels":if i==20 {json!(["CATEGORY_PROMOTIONS"])} else {json!(["INBOX"])}});
            c.execute("INSERT INTO gmail_messages VALUES('fixture',?1,?1,?2,1,?3,'revision',?4)",rusqlite::params![id,time,if i==21 {0} else {1},snapshot.to_string()]).unwrap();
        }
        let (first,failed)=tool(&c,None,"recent_activity",json!({"days":3}));
        assert!(!failed);
        assert_eq!(first["mail"].as_array().unwrap().len(),15);
        assert_eq!(first["mailCoverage"]["hasMore"],true);
        let (second,failed)=tool(&c,None,"recent_activity",first["mailCoverage"]["nextCall"].clone());
        assert!(!failed);
        assert_eq!(second["mail"].as_array().unwrap().len(),5);
        assert_eq!(second["mailCoverage"]["hasMore"],false);
        assert!(second["mailCoverage"]["nextCall"].is_null());
        let ids:std::collections::BTreeSet<_>=first["mail"].as_array().unwrap().iter().chain(second["mail"].as_array().unwrap()).map(|v|v["threadId"].as_str().unwrap()).collect();
        assert_eq!(ids.len(),20);
        assert!(!ids.contains("mail-20") && !ids.contains("mail-21"));
        c.execute_batch("DROP TABLE gmail_messages").unwrap();
        let (missing,failed)=tool(&c,None,"recent_activity",json!({}));
        assert!(!failed && missing["mailCoverage"]["unavailable"]==true);
    }

    #[test]
    fn recent_activity_points_to_what_changed_and_says_what_it_cannot_read() {
        let connection = memory_db();
        let vault = std::env::temp_dir().join(format!("olympus-recent-{}", std::process::id()));
        std::fs::create_dir_all(vault.join("01 - Projects")).unwrap();
        std::fs::create_dir_all(vault.join(LEARNED_FOLDER)).unwrap();
        std::fs::write(vault.join("01 - Projects/Today.md"), "new").unwrap();
        std::fs::write(vault.join(LEARNED_FOLDER).join("abc.md"), "learned").unwrap();
        let (found, failed) = tool(&connection, Some(&vault), "recent_activity", json!({"days": 2}));
        assert!(!failed);
        assert_eq!(found["lookedBackDays"], 2);
        assert_eq!(found["thisOlympus"]["version"], env!("CARGO_PKG_VERSION"));
        assert_eq!(found["thisOlympus"]["emailAnalysis"]["chosenRoute"], "not chosen in the app");
        assert_eq!(found["thisOlympus"]["emailAnalysis"]["lastSituationUpdate"], "never");
        assert!(found["thisOlympus"]["selfCheck"].is_null(),"internal approval/scoring diagnostics should not set the everyday agenda");
        let (diagnostic,failed)=tool(&connection,Some(&vault),"recent_activity",json!({"includeDiagnostics":true}));
        assert!(!failed && diagnostic["thisOlympus"]["selfCheck"].is_object(),"operational diagnosis remains explicitly available");
        let notes = found["vaultNotes"]["changed"].as_array().unwrap();
        assert!(notes.len() == 1 && notes[0]["path"].as_str().unwrap().ends_with("Today.md"), "learned records are counted, not listed");
        assert_eq!(found["vaultNotes"]["learnedRecordsChanged"], 1);
        // Every store section is either rows or an honest marker; a database without a table never fails the call.
        for part in ["gmailConnection", "mail", "mailSituations", "chatsWithOlympus", "openTasks"] {
            assert!(found[part].is_array() || found[part]["unavailable"] == true, "{part}");
        }
        let (no_vault, failed) = tool(&connection, None, "recent_activity", json!({}));
        assert!(!failed && no_vault["vaultNotes"]["unavailable"] == true && no_vault["lookedBackDays"] == 3);
        let _ = std::fs::remove_dir_all(&vault);
    }

    #[test]
    fn a_narrowed_server_neither_lists_nor_runs_other_tools() {
        let connection = memory_db();
        let allow = vec!["list_projects".to_string(), "search_mail".to_string()];
        let ask = |method: &str, params: Value| handle_within(&connection, None, Some(&allow), &json!({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})).unwrap();
        let listed = ask("tools/list", json!({}));
        let names: Vec<&str> = listed.pointer("/result/tools").unwrap().as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert_eq!(names, ["search_mail", "list_projects"]);
        assert_eq!(ask("tools/call", json!({"name": "list_projects", "arguments": {}})).pointer("/result/isError").unwrap(), false);
        let refused = ask("tools/call", json!({"name": "read_vault_note", "arguments": {"path": "a.md"}}));
        assert_eq!(refused.pointer("/result/isError").unwrap(), true);
        assert!(refused.pointer("/result/content/0/text").unwrap().as_str().unwrap().contains("Unknown tool"));
    }
}
