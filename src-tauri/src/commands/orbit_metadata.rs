//! Lightweight navigation data from the same files and curated record parser.
//! A declared project is a filing relationship, not a claim about importance.
//! Never send bodies, excerpts, prompts, inferred profiles or execution rights.
use super::{GraphEdge, GraphNode};
use crate::commands::memory::record::{self, Record};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

const EXTRA_LIMIT: usize = 320;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrbitMetadata {
    pub notes: Vec<OrbitNote>,
    pub links: Vec<OrbitLink>,
    pub omitted: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrbitNote {
    id: String,
    category: String,
    title: String,
    project_notes: Vec<String>,
    recorded_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    excerpt_revision: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OrbitLink {
    from: String,
    to: String,
    kind: String,
}

#[derive(Default)]
pub(super) struct Inventory(Vec<Record>);

fn register<'a>(map: &mut HashMap<String, Option<&'a str>>, key: String, path: &'a str) {
    let value = map.entry(key).or_insert(Some(path));
    if *value != Some(path) {
        *value = None;
    }
}

// Session records are often written in UTC. Date-only values are calendar
// labels in their own right and should not shift at a month boundary.
fn local_date(s: &str, zone: &impl chrono::TimeZone) -> Option<String> {
    let day = if let Ok(stamp) = chrono::DateTime::parse_from_rfc3339(s) {
        stamp.with_timezone(zone).date_naive()
    } else if let Ok(stamp) = chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S%.f") {
        stamp.date()
    } else {
        chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d").ok()?
    };
    Some(day.to_string())
}

impl Inventory {
    pub(super) fn observe(&mut self, path: &str, bytes: &[u8]) {
        if path.starts_with("09 - System/") {
            return;
        }
        if let Ok(Some(parsed)) = record::parse(path, bytes) {
            if matches!(
                parsed.record.kind.as_str(),
                "project" | "decision" | "research" | "session" | "reconciliation"
            ) {
                self.0.push(parsed.record);
            }
        }
    }

    pub(super) fn project(
        &self,
        nodes: &[GraphNode],
        edges: &[GraphEdge],
        dropped: u32,
    ) -> OrbitMetadata {
        let kept: HashSet<_> = nodes.iter().map(|n| n.id.as_str()).collect();
        let anchors: HashSet<_> = nodes
            .iter()
            .filter(|n| n.is_project)
            .map(|n| n.id.as_str())
            .collect();
        let mut project_ids = HashMap::new();
        let mut ids = HashMap::new();
        for r in &self.0 {
            if !r.provisional {
                register(&mut ids, r.id.clone(), &r.path);
            }
            if let Some(id) = &r.project_id {
                register(&mut project_ids, record::key(id), &r.path);
            }
        }
        let mut aliases = HashMap::new();
        for r in &self.0 {
            let Some(id) = &r.project_id else { continue };
            if project_ids.get(&record::key(id)) != Some(&Some(r.path.as_str())) {
                continue;
            }
            for alias in r.aliases.iter().chain(r.repository.iter()) {
                register(&mut aliases, record::key(alias), &r.path);
            }
        }

        let mut candidates = Vec::new();
        for r in &self.0 {
            if r.kind == "project" || (!r.provisional && ids[&r.id].is_none()) {
                continue;
            }
            let mut project_notes: Vec<_> = r
                .project_refs
                .iter()
                .filter_map(|v| aliases.get(&record::key(v)).copied().flatten())
                .filter(|p| anchors.contains(p))
                .map(str::to_owned)
                .collect();
            project_notes.sort();
            project_notes.dedup();
            if project_notes.is_empty() && !kept.contains(r.path.as_str()) {
                continue;
            }
            // This optional date sorts saved sessions. It isn't a due date.
            let recorded_at = r
                .recorded_at
                .as_deref()
                .and_then(|s| local_date(s, &chrono::Local));
            candidates.push(OrbitNote {
                id: r.path.clone(),
                category: r.kind.clone(),
                title: r.title.clone(),
                project_notes,
                recorded_at,
                excerpt_revision: r.can_quote_in_orbit().then(|| r.revision.clone()),
            });
        }
        candidates.sort_by(|a, b| b.recorded_at.cmp(&a.recorded_at).then(a.id.cmp(&b.id)));
        let mut extra = 0;
        candidates.retain(|n| {
            if kept.contains(n.id.as_str()) {
                return true;
            }
            if extra == EXTRA_LIMIT {
                return false;
            }
            extra += 1;
            true
        });
        let mut visible = kept.clone();
        visible.extend(candidates.iter().map(|n| n.id.as_str()));
        let revisions: HashMap<_, _> = self
            .0
            .iter()
            .map(|r| (r.path.as_str(), r.revision.as_str()))
            .collect();
        let mut links = Vec::new();
        for r in &self.0 {
            if !visible.contains(r.path.as_str()) || r.provisional || ids[&r.id].is_none() {
                continue;
            }
            for (kind, refs) in [
                ("corrects", &r.corrects),
                ("supersedes", &r.supersedes),
                ("derived", &r.derived_from),
            ] {
                for id in refs {
                    let Some(Some(path)) = ids.get(id) else {
                        continue;
                    };
                    if *path == r.path || !visible.contains(path) {
                        continue;
                    }
                    let changed = kind == "derived"
                        && r.source_revisions.get(id).is_some_and(|saved| {
                            revisions.get(path).copied() != Some(saved.as_str())
                        });
                    links.push(OrbitLink {
                        from: r.path.clone(),
                        to: path.to_string(),
                        kind: if changed { "prior" } else { kind }.into(),
                    });
                }
            }
        }
        // Keep wiki edges between restored notes without changing the hop graph.
        for e in edges {
            if (!kept.contains(e.from.as_str()) || !kept.contains(e.to.as_str()))
                && visible.contains(e.from.as_str())
                && visible.contains(e.to.as_str())
            {
                links.push(OrbitLink {
                    from: e.from.clone(),
                    to: e.to.clone(),
                    kind: "wiki".into(),
                });
            }
        }
        OrbitMetadata {
            notes: candidates,
            links,
            omitted: dropped.saturating_sub(extra as u32),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn orbit_dates_follow_the_local_calendar() {
        let az = chrono::FixedOffset::west_opt(7 * 3600).unwrap();
        let date = |s: &str| local_date(s, &az);
        assert_eq!(
            date("2026-12-15T01:46:51.150342+00:00").as_deref(),
            Some("2026-12-14")
        );
        assert_eq!(date("2026-11-01T02:00:00Z").as_deref(), Some("2026-10-31"));
        assert_eq!(date("2026-12-15").as_deref(), Some("2026-12-15"));
        assert_eq!(
            date("2026-12-15T00:30:00-07:00").as_deref(),
            Some("2026-12-15")
        );
        assert!(date("2026-02-30").is_none());
        assert!(date("2026-01-30 invalid").is_none());
    }

    fn project(path: &str, name: &str) -> (Record, GraphNode) {
        let node = GraphNode {
            id: path.into(),
            title: name.into(),
            folder: "Projects".into(),
            hop: Some(0),
            is_project: true,
            degree: 0,
        };
        let r = Record {
            path: path.into(),
            title: name.into(),
            id: path.into(),
            project_id: Some("alpha".into()),
            kind: "project".into(),
            aliases: vec![name.into()],
            ..Record::default()
        };
        (r, node)
    }

    fn session(id: usize) -> Record {
        Record {
            id: format!("record-{id}"),
            path: format!("Sessions/{id}.md"),
            kind: "session".into(),
            project_refs: vec!["A".into()],
            revision: "updated".into(),
            ..Record::default()
        }
    }

    #[test]
    fn duplicate_id_must_not_silently_claim_a_memory() {
        let (a, one) = project("A.md", "A");
        let (b, two) = project("B.md", "B");
        let record = session(1);
        let ambiguous =
            Inventory(vec![a.clone(), b, record.clone()]).project(&[one.clone(), two], &[], 1);
        assert!(ambiguous.notes.is_empty());
        let mut duplicate = session(2);
        duplicate.id = record.id.clone();
        let result = Inventory(vec![a, record, duplicate]).project(&[one], &[], 2);
        assert!(result.notes.is_empty());
        assert_eq!(result.omitted, 2);
    }

    #[test]
    fn stale_derivation_is_visible_and_the_extra_inventory_is_bounded() {
        let (mut a, one) = project("A.md", "A");
        a.derived_from = vec!["record-1".into(), "record-2".into()];
        a.source_revisions
            .insert("record-1".into(), "before".into());
        a.source_revisions
            .insert("record-2".into(), "updated".into());
        let mut rows = vec![a];
        for n in 0..EXTRA_LIMIT + 4 {
            rows.push(session(n));
        }
        rows.last_mut().unwrap().recorded_at = Some("2026-12-14".into());
        let result = Inventory(rows).project(&[one], &[], (EXTRA_LIMIT + 4) as u32);
        assert_eq!(result.notes.len(), EXTRA_LIMIT);
        assert_eq!(result.notes[0].recorded_at.as_deref(), Some("2026-12-14"));
        assert_eq!(result.omitted, 4);
        assert_eq!(result.links[0].kind, "prior");
        assert_eq!(result.links[1].kind, "derived");
    }
}
