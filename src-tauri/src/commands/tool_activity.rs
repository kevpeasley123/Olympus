//! One observer per provider stream. Never retain an excerpt of tool output.
use super::*;
use std::collections::{BTreeMap, BTreeSet};

type Key = (String, String);
#[derive(Default)]
pub(crate) struct ToolActivity {
    pending: BTreeMap<Key, Draft>,
    seen: BTreeSet<Key>,
}
const LIMIT: usize = 2048;
fn key(frame: &Value, id: &Value) -> Option<Key> {
    let owner = match &frame["parent_tool_use_id"] {
        Value::Null => "",
        Value::String(v) if !v.is_empty() && v.len() <= 256 => v,
        _ => return None,
    };
    let id = id.as_str().filter(|v| !v.is_empty() && v.len() <= 256)?;
    Some((owner.to_string(), id.to_string()))
}
fn outcome(mut request: Draft, kind: &'static str) -> Draft {
    let file = request.path.as_deref().map(file_name).unwrap_or("file");
    let verb = match kind {
        "source_read" => "Read",
        "source_edited" => "Edited",
        "tool_failed" => "Failed to access",
        _ => "Unconfirmed access to",
    };
    request.summary = clip(&format!("{verb} {file}"), SUMMARY_LIMIT);
    request.kind = kind;
    request.detail = None;
    request
}
fn confirmed(request: &Draft, block: &Value) -> bool {
    if block.get("is_error").is_some_and(|v| v != false) {
        return false;
    }
    let text = match &block["content"] {
        Value::String(s) => s.as_str(),
        Value::Array(parts) if parts.len() == 1 && parts[0]["type"] == "text" => {
            parts[0]["text"].as_str().unwrap_or("")
        }
        _ => return false,
    };
    if text.trim().is_empty() || text.trim_start().starts_with("<tool_use_error>") {
        return false;
    }
    if request.tool.as_deref() == Some("mcp__olympus__read_vault_note") {
        let Ok(result) = serde_json::from_str::<Value>(text) else {
            return false;
        };
        let Some(path) = result["path"].as_str() else {
            return false;
        };
        return request
            .path
            .as_ref()
            .is_some_and(|p| p.replace('\\', "/") == path.replace('\\', "/"))
            && result["content"]
                .as_str()
                .is_some_and(|s| !s.trim().is_empty());
    }
    // A non-error result is the provider's report, not independent file verification.
    true
}
impl ToolActivity {
    pub(crate) fn observe(&mut self, frame: &Value) -> Vec<Draft> {
        let mut events = vec![];
        let blocks = frame["message"]["content"].as_array().into_iter().flatten();
        match frame["type"].as_str() {
            Some("assistant") => {
                for b in blocks.filter(|b| b["type"] == "tool_use") {
                    let Some(id) = key(frame, &b["id"]) else {
                        continue;
                    };
                    if self.seen.contains(&id) {
                        if let Some(old) = self.pending.remove(&id) {
                            events.push(outcome(old, "source_unknown"))
                        }
                        continue;
                    }
                    if self.seen.len() >= LIMIT {
                        continue;
                    }
                    self.seen.insert(id.clone());
                    let Some(name) = b["name"].as_str() else {
                        continue;
                    };
                    if !matches!(
                        name,
                        "Read"
                            | "Edit"
                            | "Write"
                            | "MultiEdit"
                            | "NotebookEdit"
                            | "mcp__olympus__read_vault_note"
                    ) {
                        continue;
                    }
                    let d = tool_use(name, &b["input"], !id.0.is_empty());
                    if d.path
                        .as_ref()
                        .is_some_and(|s| !s.is_empty() && s.len() <= 2048)
                    {
                        self.pending.insert(id, d);
                    }
                }
            }
            Some("user") => {
                for b in blocks.filter(|b| b["type"] == "tool_result") {
                    let request =
                        key(frame, &b["tool_use_id"]).and_then(|id| self.pending.remove(&id));
                    if let Some(d) = request {
                        let kind = if b["is_error"] == true {
                            "tool_failed"
                        } else if !confirmed(&d, b) {
                            "source_unknown"
                        } else if d.kind == "file_edit" {
                            "source_edited"
                        } else {
                            "source_read"
                        };
                        events.push(outcome(d, kind));
                    } else if b["is_error"] == true {
                        events.push(draft(
                            "tool_failed",
                            "A tool call failed".into(),
                            !frame["parent_tool_use_id"].is_null(),
                        ))
                    }
                }
                return events;
            }
            Some("result") if frame["parent_tool_use_id"].is_null() => {
                events.extend(
                    std::mem::take(&mut self.pending)
                        .into_values()
                        .map(|d| outcome(d, "source_unknown")),
                );
            }
            _ => {}
        }
        events.extend(normalize_claude_value(frame));
        events
    }
}

#[cfg(test)]
mod activity_tests {
    use super::*;
    use serde_json::json;

    fn request(id: &str, path: &str) -> Value {
        json!({"type":"assistant","message":{"content":[{"type":"tool_use","id":id,"name":"mcp__olympus__read_vault_note","input":{"path":path}}]}})
    }
    fn response(id: &str, path: &str) -> Value {
        let body = json!({"path":path,"content":"SENSITIVE BODY"}).to_string();
        json!({"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":id,"content":[{"type":"text","text":body}]}]}})
    }
    #[test]
    fn file_activity_waits_for_a_matching_result() {
        let mut observer = ToolActivity::default();
        let a = observer.observe(&request("one", "a/Plan.md"));
        assert!(a[0].summary.starts_with("Requested"));
        observer.observe(&request("two", "b/Plan.md"));
        let ok = response("two", "b/Plan.md");
        let event = observer.observe(&ok);
        assert_eq!(event.len(), 1);
        assert_eq!(event[0].kind, "source_read");
        assert_eq!(event[0].path.as_deref(), Some("b/Plan.md"));
        assert!(!format!("{:?}", event).contains("SENSITIVE"));
        assert!(observer.observe(&ok).is_empty());
        let mut err = response("one", "a/Plan.md");
        err["message"]["content"][0]["is_error"] = json!(true);
        let failed = observer.observe(&err);
        assert_eq!(failed.len(), 1);
        assert_eq!(failed[0].kind, "tool_failed");
        assert_eq!(failed[0].path.as_deref(), Some("a/Plan.md"));
    }
    #[test]
    fn wrong_result_and_interruption_never_count_as_access() {
        let mut observer = ToolActivity::default();
        observer.observe(&request("one", "a/Plan.md"));
        let mut other = response("one", "a/Plan.md");
        other["parent_tool_use_id"] = json!("helper");
        assert!(observer.observe(&other).is_empty());
        let mismatch = observer.observe(&response("one", "b/Plan.md"));
        assert_eq!(mismatch[0].kind, "source_unknown");
        observer.observe(&request("two", "a/Plan.md"));
        let end = observer.observe(&json!({"type":"result","subtype":"success"}));
        assert_eq!(end[0].kind, "source_unknown");
        assert_eq!(end.last().unwrap().kind, "result");
        assert!(observer.observe(&response("two", "a/Plan.md")).is_empty());
    }
    #[test]
    fn repository_access_is_bound_to_its_stream_and_never_copies_output() {
        for (tool, kind) in [("Read", "source_read"), ("Edit", "source_edited")] {
            let mut observer = ToolActivity::default();
            let path = "C:/workspace/notes.md";
            let first=observer.observe(&json!({"type":"assistant","message":{"content":[{"type":"tool_use","id":"abc","name":tool,"input":{"file_path":path}}]}}));
            assert!(first[0].summary.starts_with("Requested"));
            let done = json!({"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"abc","content":"SENSITIVE BODY"}]}});
            assert!(ToolActivity::default().observe(&done).is_empty());
            let second = observer.observe(&done);
            assert_eq!(second[0].kind, kind);
            assert!(second[0].detail.is_none());
            assert_eq!(second[0].path.as_deref(), Some(path));
        }
    }
}
