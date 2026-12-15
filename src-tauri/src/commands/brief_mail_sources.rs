//! Track successful reads separately from requested paths and search hits.
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default, Clone)]
pub struct SourceReads {
    known: BTreeSet<String>,
    read: BTreeSet<String>,
    // A partial or inconsistent thread can still support a scoped claim,
    // but must never authorize an edit to the whole thread's attention.
    thread_versions: BTreeMap<String, Option<(String, String)>>,
    notes: BTreeSet<String>,
    listed_projects: bool,
    // Evidence is run-local. Never combine two versions of a cited note,
    // including when the second read happened in an editorial retry.
    revisions: BTreeMap<String, String>,
    changed: BTreeSet<String>,
    paged_notes: BTreeSet<String>,
    paged_threads: BTreeSet<String>,
    pending: BTreeMap<String, (String, Option<String>)>,
}

impl SourceReads {
    fn bind_thread(&mut self, id: &str, version: Option<(String, String)>) {
        self.thread_versions
            .entry(id.to_owned())
            .and_modify(|old| {
                if *old != version {
                    *old = None;
                }
            })
            .or_insert(version);
    }

    pub(crate) fn thread_version(&self, thread: &str) -> Option<&(String, String)> {
        if self.paged_threads.contains(thread) {
            return None;
        }
        self.thread_versions.get(thread)?.as_ref()
    }

    fn note_revision(&mut self, path: &str, revision: &str) {
        if self
            .revisions
            .get(path)
            .is_some_and(|known| known != revision)
        {
            self.changed.insert(path.to_owned());
        } else {
            self.revisions.insert(path.to_owned(), revision.to_owned());
        }
    }

    pub fn observe(&mut self, frame: &Value) {
        let Some(blocks) = frame["message"]["content"].as_array() else {
            return;
        };
        for block in blocks {
            if frame["type"] == "assistant" && block["type"] == "tool_use" {
                let Some(tool) = block["name"]
                    .as_str()
                    .and_then(|s| s.strip_prefix("mcp__olympus__"))
                else {
                    continue;
                };
                if !matches!(
                    tool,
                    "read_vault_note"
                        | "read_mail_thread"
                        | "search_mail"
                        | "recent_activity"
                        | "list_projects"
                ) {
                    continue;
                }
                let Some(id) = block["id"].as_str() else {
                    continue;
                };
                if tool == "read_vault_note" {
                    let path = block["input"]["path"].as_str().map(normalize_path);
                    if self.pending.len() < 2048 {
                        self.pending.insert(id.into(), (tool.into(), path));
                    }
                    continue;
                }
                let thread = block["input"]["thread_id"]
                    .as_str()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned);
                if tool == "read_mail_thread" {
                    if let Some(thread) = &thread {
                        self.known.insert(thread.clone());
                    }
                }
                if self.pending.len() < 2048 {
                    self.pending.insert(id.into(), (tool.into(), thread));
                }
            } else if frame["type"] == "user" && block["type"] == "tool_result" {
                let Some((tool, requested)) = block["tool_use_id"]
                    .as_str()
                    .and_then(|id| self.pending.remove(id))
                else {
                    continue;
                };
                if block["is_error"] == true {
                    continue;
                }
                let texts: Vec<&str> = match &block["content"] {
                    Value::String(s) => vec![s],
                    Value::Array(parts) => parts
                        .iter()
                        .filter(|p| p["type"] == "text")
                        .filter_map(|p| p["text"].as_str())
                        .collect(),
                    _ => vec![],
                };
                for text in texts {
                    let Ok(value) = serde_json::from_str::<Value>(text) else {
                        continue;
                    };
                    if tool == "list_projects" {
                        // An empty project registry is still a real check.
                        self.listed_projects |= value.is_array();
                    } else if tool == "read_vault_note" {
                        let Some(path) = value["path"].as_str().map(normalize_path) else {
                            continue;
                        };
                        if !path.is_empty()
                            && requested.as_ref() == Some(&path)
                            && value["content"]
                                .as_str()
                                .is_some_and(|s| !s.trim().is_empty())
                        {
                            let from = value["from"].as_u64().unwrap_or(0);
                            let prose = value["proseFrom"].as_u64().unwrap_or(0);
                            if let Some(revision) = value["noteRevision"].as_str() {
                                self.note_revision(&path, revision);
                            }
                            if from > prose || !value["nextFrom"].is_null() {
                                self.paged_notes.insert(path.clone());
                            }
                            self.notes.insert(path);
                        }
                    } else if tool == "read_mail_thread" {
                        if let (Some(thread), Some(messages)) =
                            (requested.as_deref(), value.as_array())
                        {
                            if messages.iter().any(|m| {
                                m["threadId"] == thread
                                    && m["cleanText"]
                                        .as_str()
                                        .is_some_and(|s| !s.trim().is_empty())
                            }) {
                                self.read.insert(thread.into());
                                self.bind_thread(thread, thread_snapshot(thread, messages));
                                if messages.iter().any(|m| {
                                    m["threadId"] == thread
                                        && (m["bodyFrom"].as_u64().unwrap_or(0) > 0
                                            || !m["nextRead"].is_null())
                                }) {
                                    self.paged_threads.insert(thread.into());
                                }
                            }
                        }
                    } else {
                        collect_ids(&value, &mut self.known, 0);
                    }
                }
            }
        }
    }

    pub fn extend(&mut self, earlier: &Self) {
        self.listed_projects |= earlier.listed_projects;
        self.notes.extend(earlier.notes.iter().cloned());
        self.known.extend(earlier.known.iter().cloned());
        self.read.extend(earlier.read.iter().cloned());
        for (thread, version) in &earlier.thread_versions {
            self.bind_thread(thread, version.clone());
        }
        self.paged_notes.extend(earlier.paged_notes.iter().cloned());
        self.changed.extend(earlier.changed.iter().cloned());
        for (path, revision) in &earlier.revisions {
            self.note_revision(path, revision);
        }
        self.paged_threads
            .extend(earlier.paged_threads.iter().cloned());
    }

    pub fn looked_beyond_mail(&self) -> bool {
        self.listed_projects || self.notes.iter().any(|path| !self.changed.contains(path))
    }

    // A receipt identifies one opened source. A reference with multiple matches
    // cannot safely be shortened to the first one in sorted order.
    pub fn receipt(&self, tool: &str, reference: &str) -> Option<(&str, bool)> {
        match tool {
            "read_mail_thread" => {
                let mut matches = self.read.iter().filter(|id| mentions(reference, id));
                let id = matches.next()?;
                matches
                    .next()
                    .is_none()
                    .then(|| (id.as_str(), self.paged_threads.contains(id)))
            }
            "read_vault_note" => {
                let reference = normalize_path(reference);
                let mut matches = self
                    .notes
                    .iter()
                    .filter(|path| path_in_reference(&reference, path));
                let path = self.notes.get(&reference).or_else(|| {
                    let first = matches.next()?;
                    matches.next().is_none().then_some(first)
                })?;
                if self.changed.contains(path) {
                    return None;
                }
                Some((path.as_str(), self.paged_notes.contains(path)))
            }
            _ => None,
        }
    }

    #[cfg(test)]
    fn confirms(&self, tool: &str, reference: &str) -> Option<bool> {
        matches!(tool, "read_vault_note" | "read_mail_thread")
            .then(|| self.receipt(tool, reference).is_some())
    }

    pub fn validate(&self, answer: &Value) -> Result<(), String> {
        let Some(items) = answer["items"].as_array() else {
            return Ok(());
        };
        for (index, item) in items.iter().enumerate() {
            let Some(sources) = item["sources"].as_array() else {
                continue;
            };
            let opened_citation = sources.iter().any(|s| {
                s["tool"] == "read_mail_thread"
                    && s["reference"]
                        .as_str()
                        .is_some_and(|r| self.receipt("read_mail_thread", r).is_some())
            });
            for source in sources {
                let tool = source["tool"].as_str().unwrap_or("");
                let reference = source["reference"].as_str().unwrap_or("");
                if tool == "read_vault_note" && self.receipt(tool, reference).is_none() {
                    return Err(format!("Brief item {} needs one confirmed, consistent note read per citation. Use the exact returned path from read_vault_note. If the note changed between reads, omit that claim from speech and written support for this run.", index + 1));
                }
                let invalid = match tool {
                    "read_mail_thread" => self.receipt(tool, reference).is_none(),
                    "search_mail" => !opened_citation,
                    _ => false,
                };
                let unread_lead =
                    matches!(tool, "read_mail_thread" | "search_mail" | "recent_activity")
                        && self
                            .known
                            .iter()
                            .any(|id| mentions(reference, id) && !self.read.contains(id));
                if invalid || unread_lead {
                    return Err(format!("Brief item {} cites mail without a successful original-thread body read. Open the relevant thread with read_mail_thread and cite its exact threadId, or remove the unsupported claim from both the spoken brief and written items. Search results and attention leads are not original reads.", index + 1));
                }
            }
        }
        Ok(())
    }
}

// Mirror the ordering and exact identity fields of situations::thread_signatures.
// Comparing to the complete local view excludes clipped, stale and mixed reads.
// No subject, body or participant enters this binding.
fn thread_snapshot(thread: &str, messages: &[Value]) -> Option<(String, String)> {
    let account = messages.first()?["accountId"].as_str()?;
    if account.is_empty() || messages.len() > 20 {
        return None;
    }
    let mut rows = BTreeMap::new();
    for message in messages {
        if message["accountId"] != account || message["threadId"] != thread {
            return None;
        }
        let id = message["id"].as_str()?;
        let date = message["internalDate"].as_i64()?;
        let fingerprint = message["fingerprint"].as_str()?;
        if id.is_empty() || fingerprint.is_empty() || rows.insert((date, id), fingerprint).is_some()
        {
            return None;
        }
    }
    let mut material = String::new();
    for ((date, id), fp) in rows {
        material.push_str(&format!("{id}:{fp}:{date}\n"));
    }
    Some((
        account.to_owned(),
        super::vault_write::content_fingerprint(&material),
    ))
}

fn normalize_path(path: &str) -> String {
    path.trim().trim_start_matches("./").replace('\\', "/")
}

pub(super) fn path_in_reference(reference: &str, path: &str) -> bool {
    if path.is_empty() {
        return false;
    }
    reference.match_indices(path).any(|(offset, _)| {
        let before = reference[..offset].chars().next_back();
        let after = reference[offset + path.len()..].chars().next();
        before.is_none_or(|ch| ch.is_whitespace() || "[:(`'\"".contains(ch))
            && after.is_none_or(|ch| ch.is_whitespace() || "]:),#`'\"".contains(ch))
    })
}

fn mentions(reference: &str, id: &str) -> bool {
    reference
        .split(|c: char| !(c.is_alphanumeric() || c == '-' || c == '_'))
        .any(|part| part == id)
}

// Inspect structured identifiers only; body text and generated prose remain inert.
fn collect_ids(value: &Value, ids: &mut BTreeSet<String>, depth: usize) {
    if depth > 16 || ids.len() >= 4096 {
        return;
    }
    match value {
        Value::Object(fields) => {
            for (key, value) in fields {
                if key == "threadId" {
                    if let Some(id) = value.as_str().filter(|s| !s.is_empty()) {
                        ids.insert(id.into());
                    }
                } else {
                    collect_ids(value, ids, depth + 1);
                }
            }
        }
        Value::Array(values) => {
            for value in values {
                collect_ids(value, ids, depth + 1);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_complete_note_body_can_follow_yaml_but_different_revisions_never_merge() {
        let tool = "read_vault_note";
        let path = "Plans/Workshop.md";
        let open = |reads: &mut SourceReads, id: &str, revision: &str, from: u64| {
            reads.observe(&ask(id, tool, json!({"path":path})));
            reads.observe(&reply(
                id,
                json!({
                    "path":path,"from":from,"proseFrom":38,"nextFrom":null,
                    "noteRevision":revision,"content":"Access requires confirmation."
                }),
            ));
        };
        let mut first = SourceReads::default();
        open(&mut first, "initial", "revision-one", 38);
        assert_eq!(first.receipt(tool, path), Some((path, false)));
        assert!(first.validate(&item(tool, path)).is_ok());
        assert!(first.validate(&item(tool, "Other/Workshop.md")).is_err());
        let mut second = SourceReads::default();
        open(&mut second, "page", "revision-one", 80);
        second.extend(&first);
        assert_eq!(second.receipt(tool, path), Some((path, true)));
        let mut retry = SourceReads::default();
        open(&mut retry, "edited", "revision-two", 38);
        retry.extend(&second);
        assert!(retry.validate(&item(tool, path)).is_err());
        open(&mut first, "edited", "revision-two", 38);
        assert!(first.receipt(tool, path).is_none());
        assert!(first
            .validate(&item("list_projects", "current overview"))
            .is_ok());
    }

    #[test]
    fn only_the_matching_successful_note_result_confirms_a_read() {
        let mut reads = SourceReads::default();
        let tool = "read_vault_note";
        let path = "Plans/Sketch.md";
        let body = json!({"path":path,"content":"Try one experiment."});
        for id in ["a", "b", "c", "d", "e"] {
            reads.observe(&ask(id, tool, json!({"path":path})));
        }
        reads.observe(&reply("unknown", body.clone()));
        reads.observe(&reply("a", json!({"path":path,"content":""})));
        reads.observe(&reply(
            "b",
            json!({"path":"Other.md","content":"Something else."}),
        ));
        let mut error = reply("c", body.clone());
        error["message"]["content"][0]["is_error"] = json!(true);
        reads.observe(&error);
        reads.observe(&reply("c", body.clone()));
        assert_eq!(reads.confirms(tool, path), Some(false));
        reads.observe(&reply("d", body));
        let mut revision = SourceReads::default();
        revision.extend(&reads);
        assert_eq!(revision.confirms(tool, "Plans/Sketch.md: idea"), Some(true));
        for wrong in [
            "Other/Plans/Sketch.md",
            "Plans/Sketch.md.bak",
            "Sketch.md",
            "Other.md",
        ] {
            assert_eq!(revision.confirms(tool, wrong), Some(false));
        }
        assert_eq!(revision.confirms("read_mail_thread", path), Some(false));
    }

    fn ask(id: &str, tool: &str, input: Value) -> Value {
        json!({"type":"assistant","message":{"content":[{"type":"tool_use","id":id,"name":format!("mcp__olympus__{tool}"),"input":input}]}})
    }
    fn reply(id: &str, value: Value) -> Value {
        json!({"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":id,"content":[{"type":"text","text":value.to_string()}]}]}})
    }
    fn body(id: &str) -> Value {
        json!([{"threadId":id,"cleanText":"The source body.","bodyFrom":0,"nextRead":null}])
    }
    fn item(tool: &str, reference: &str) -> Value {
        json!({"items":[{"headline":"A source-backed item","why":"Its consequence.","sources":[{"tool":tool,"reference":reference}]}]})
    }
    fn read(evidence: &mut SourceReads, call: &str, thread: &str) {
        evidence.observe(&ask(call, "read_mail_thread", json!({"thread_id":thread})));
        evidence.observe(&reply(call, body(thread)));
    }

    #[test]
    fn a_discovery_lead_requires_an_original_read() {
        let mut evidence = SourceReads::default();
        evidence.observe(&ask("activity", "recent_activity", json!({})));
        evidence.observe(&reply("activity",json!({"mailAttention":{"items":[{"threadId":"18c","summary":"Generated suggestion"}]}})));
        let answer = item(
            "recent_activity",
            "mailAttention lead for thread 18c; original not opened",
        );
        assert!(
            evidence.validate(&answer).is_err(),
            "A discovered ID is not an original read"
        );
        assert!(evidence.validate(&item("read_mail_thread", "18c")).is_err());
        read(&mut evidence, "open", "18c");
        assert!(evidence.read.contains("18c"));
        assert!(evidence.validate(&answer).is_ok());
        assert!(evidence
            .validate(&item("read_mail_thread", "18c (the opened thread)"))
            .is_ok());
    }

    #[test]
    fn requests_errors_empty_wrong_and_unpaired_results_do_not_count_as_reads() {
        for response in [
            reply("open", json!([])),
            reply("open", body("other")),
            reply("unpaired", body("18c")),
            reply(
                "open",
                json!([{"threadId":"18c","subject":"Only a subject"}]),
            ),
            reply("open", json!([{"threadId":"18c","cleanText":""}])),
            json!({"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"open","is_error":true,"content":body("18c").to_string()}]}}),
        ] {
            let mut evidence = SourceReads::default();
            evidence.observe(&ask("open", "read_mail_thread", json!({"thread_id":"18c"})));
            assert!(evidence.validate(&item("read_mail_thread", "18c")).is_err());
            evidence.observe(&response);
            assert!(evidence.read.is_empty(), "accepted {response}");
            assert!(evidence.validate(&item("read_mail_thread", "18c")).is_err());
        }
    }

    #[test]
    fn both_result_text_shapes_work_but_foreign_and_wrong_role_frames_do_not() {
        let mut evidence = SourceReads::default();
        evidence.observe(&ask(
            "open",
            "read_mail_thread",
            json!({"thread_id":" 18c "}),
        ));
        evidence.observe(&json!({"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"open","content":body("18c").to_string()}]}}));
        assert!(evidence.read.contains("18c"));
        let mut wrong = ask("fake", "read_mail_thread", json!({"thread_id":"18d"}));
        wrong["type"] = json!("user");
        evidence.observe(&wrong);
        evidence.observe(&reply("fake", body("18d")));
        let mut foreign = ask("foreign", "read_mail_thread", json!({"thread_id":"18e"}));
        foreign["message"]["content"][0]["name"] = json!("mcp__other__read_mail_thread");
        evidence.observe(&foreign);
        evidence.observe(&reply("foreign", body("18e")));
        assert_eq!(evidence.read, BTreeSet::from(["18c".into()]));
    }

    #[test]
    fn a_search_query_is_not_support_but_metadata_and_supplementary_search_are_allowed() {
        let mut evidence = SourceReads::default();
        evidence.observe(&ask(
            "search",
            "search_mail",
            json!({"query":"appointment"}),
        ));
        evidence.observe(&reply(
            "search",
            json!([{"threadId":"18c","snippet":"An excerpt"}]),
        ));
        assert!(evidence
            .validate(&item("search_mail", "appointment"))
            .is_err());
        assert!(evidence
            .validate(&item("recent_activity", "Current Gmail connection status"))
            .is_ok());
        assert!(evidence
            .validate(&item("read_vault_note", "01 - Projects/Current.md"))
            .is_err());
        read(&mut evidence, "open", "18c");
        let mut supported = item("read_mail_thread", "18c");
        supported["items"][0]["sources"]
            .as_array_mut()
            .unwrap()
            .push(json!({"tool":"search_mail","reference":"appointment"}));
        assert!(evidence.validate(&supported).is_ok());
    }

    #[test]
    fn revision_preserves_paging_and_rejects_ambiguous_mail_references() {
        let mut reads = SourceReads::default();
        reads.observe(&ask("m", "read_mail_thread", json!({"thread_id":"18c"})));
        reads.observe(&reply(
            "m",
            json!([{"threadId":"18c","cleanText":"Next page","bodyFrom":40}]),
        ));
        read(&mut reads, "m2", "18d");
        let mut revision = SourceReads::default();
        revision.extend(&reads);
        assert_eq!(
            revision.receipt("read_mail_thread", "Thread 18c: a detail"),
            Some(("18c", true))
        );
        assert_eq!(
            revision.receipt("read_mail_thread", "18d"),
            Some(("18d", false))
        );
        assert!(revision
            .validate(&item("read_mail_thread", "18c and 18d"))
            .is_err());
    }

    #[test]
    fn identifiers_match_whole_tokens_and_unread_supplementary_leads_still_refuse() {
        let mut evidence = SourceReads::default();
        read(&mut evidence, "open", "18c");
        for reference in ["18c0", "x18c", "prefix-18c", "18c_suffix"] {
            assert!(
                evidence
                    .validate(&item("read_mail_thread", reference))
                    .is_err(),
                "accepted {reference}"
            );
        }
        evidence.observe(&ask("activity", "recent_activity", json!({})));
        evidence.observe(&reply("activity", json!({"mail":[{"threadId":"18d"}]})));
        let mut mixed = item("read_mail_thread", "18c");
        mixed["items"][0]["sources"]
            .as_array_mut()
            .unwrap()
            .push(json!({"tool":"recent_activity","reference":"thread 18d"}));
        assert!(evidence.validate(&mixed).is_err());
    }

    #[test]
    fn successful_reads_survive_a_revision_but_pending_calls_do_not() {
        let mut earlier = SourceReads::default();
        read(&mut earlier, "first", "18c");
        earlier.observe(&ask(
            "pending",
            "read_mail_thread",
            json!({"thread_id":"18d"}),
        ));
        let mut revised = SourceReads::default();
        revised.extend(&earlier);
        assert!(revised.validate(&item("read_mail_thread", "18c")).is_ok());
        revised.observe(&reply("pending", body("18d")));
        assert!(revised.validate(&item("read_mail_thread", "18d")).is_err());
    }
}
