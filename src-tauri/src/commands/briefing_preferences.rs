//! Bounded shared planning evidence for the opening brief.
use super::{briefing_vault_context::{self, SourceBinding}, memory::{MemoryReader, Packet, Query}};
use rusqlite::Connection;

pub(crate) fn use_memory(connection: &Connection) -> Result<bool, String> {
    super::chat_memory::preference(connection,"chatMemory.use")
        .map_err(|_| "Briefing memory permission could not be read.".to_string())
}

pub(crate) fn require_memory(connection: &Connection) -> Result<(), String> {
    if use_memory(connection)? { Ok(()) } else {
        Err("Briefing memory was switched off while this brief was being prepared.".into())
    }
}

pub(crate) struct PreferenceContext {
    pub packet: Packet,
    request: Query,
    selected: Vec<SourceBinding>,
}

/// Prefer the current reconciled view for automatic preference injection.
/// Explicit source reads and historical recall retain the original records.
fn omit_reconciled_history(packet: &mut Packet) {
    use std::collections::{BTreeMap, BTreeSet};
    let projects: BTreeMap<_, _> = packet.sources.iter()
        .filter(|s| s.record.kind == "project" && !s.record.provisional
            && s.record.project_id.as_deref() == Some("olympus"))
        .map(|s| (s.record.id.clone(), &s.record)).collect();
    if projects.len() != 1 { return; }
    let project = projects.values().next().unwrap();
    let mut omitted: BTreeSet<String> = packet.sources.iter()
        .filter(|s| s.record.kind != "project" && project.derived_from.contains(&s.record.id)
            && project.source_revisions.get(&s.record.id) == Some(&s.record.revision))
        .map(|s| s.record.id.clone()).collect();
    // A correction chain stays together unless every member was incorporated
    // at its exact current revision. An unseen target is conservatively retained.
    loop {
        let before = omitted.len();
        for source in &packet.sources {
            for target in source.record.corrects.iter().chain(&source.record.supersedes) {
                if omitted.contains(&source.record.id) != omitted.contains(target) {
                    omitted.remove(&source.record.id);
                    omitted.remove(target);
                }
            }
        }
        if omitted.len() == before { break; }
    }
    packet.sources.retain(|s| !omitted.contains(&s.record.id));
}

impl PreferenceContext {
    pub fn capture(reader: &MemoryReader, enabled: bool) -> Result<Option<Self>, String> {
        if !enabled { return Ok(None); }
        let request = Query {
            question: "morning brief preferences priorities".into(),
            active_project: Some("olympus".into()),
            recent_questions: vec![],
        };
        let mut packet = briefing_vault_context::query(reader, &request.question, request.active_project.as_deref())?;
        // General recall also admits global research and alias-derived scopes.
        // Automatic preference injection requires explicit canonical ownership.
        let scope_matches = packet.scope == ["olympus"];
        let allowed = |source: &super::memory::Source| {
            scope_matches && matches!(source.record.kind.as_str(), "project" | "session" | "decision" | "reconciliation")
                && (source.record.project_id.as_deref() == Some("olympus") || source.record.project_refs.iter().any(|id| id == "olympus"))
        };
        let mut excluded: std::collections::BTreeSet<String> = packet.sources.iter().filter(|source| !allowed(source))
            .map(|source| source.record.id.clone()).collect();
        // A correction and its target are one evidence component. Dropping only
        // a direct target can resurrect an older claim further down the chain.
        loop {
            let before = excluded.len();
            for source in &packet.sources {
                for target in source.record.corrects.iter().chain(&source.record.supersedes) {
                    if excluded.contains(&source.record.id) || excluded.contains(target) {
                        excluded.insert(source.record.id.clone());
                        excluded.insert(target.clone());
                    }
                }
            }
            if excluded.len() == before { break; }
        }
        packet.sources.retain(|source| !excluded.contains(&source.record.id));
        // Global index diagnostics may name unrelated private records.
        packet.warnings.clear();
        if !scope_matches {
            packet.scope.clear();
            packet.status = "unavailable".into();
            packet.warnings.push("No unambiguous Olympus preference scope was available.".into());
        }
        // Reconciled records still bind validation even though their old prose
        // is not injected again. A changed original invalidates this snapshot.
        let selected = briefing_vault_context::bindings(&packet);
        omit_reconciled_history(&mut packet);
        Ok(Some(Self { packet, request, selected }))
    }

    pub fn validate(&self, reader: &MemoryReader, enabled: bool) -> Result<(), String> {
        if !enabled { return Err("Briefing memory was switched off while this brief was being prepared.".into()); }
        briefing_vault_context::revalidate(reader, &self.request, &self.selected)
    }

    pub fn receipt(&self) -> serde_json::Value {
        let sources = briefing_vault_context::bindings(&self.packet);
        let reconciled: Vec<_> = self.selected.iter().filter(|s| !sources.contains(s)).collect();
        serde_json::json!({"status": self.packet.status, "sources": sources, "reconciledSources": reconciled, "generation": self.packet.generation})
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::memory::MemoryService;
    use std::{fs, path::PathBuf, time::{Duration, Instant}};

    #[test]
    fn preference_permission_read_errors_do_not_enable_memory() {
        let c = Connection::open_in_memory().unwrap();
        assert!(use_memory(&c).is_err(), "a missing/unreadable settings table is not permission");
        crate::commands::migrations::apply(&c).unwrap();
        assert!(use_memory(&c).unwrap(), "absent preference retains the existing default");
        c.execute("INSERT INTO settings(key,value) VALUES ('chatMemory.use','false')", []).unwrap();
        assert!(!use_memory(&c).unwrap());
    }

    struct Fixture { root: PathBuf, vault: PathBuf, service: Option<MemoryService> }
    impl Fixture {
        fn new() -> Self {
            let root = std::env::temp_dir().join(format!("olympus-preference-test-{}", crate::commands::delegation::run_id()));
            let vault = root.join("vault");
            fs::create_dir_all(vault.join("01 - Projects")).unwrap();
            fs::create_dir_all(vault.join("08 - Daily Briefs/Sessions")).unwrap();
            fs::create_dir_all(vault.join("02 - Research")).unwrap();
            fs::write(vault.join("02 - Research/private-research.md"), "---\nschema_version: 1\nrecord_id: unrelated-research\ntype: research\ntags: [olympus/research]\nproject_ids: [unrelated]\n---\n# Morning brief preferences priorities\nUNRELATED_PRIVATE_RESEARCH_SENTINEL\n").unwrap();
            fs::write(vault.join("01 - Projects/Olympus.md"), "---\nschema_version: 1\nrecord_id: project-olympus\nproject_id: olympus\ntitle: Olympus\ntype: project\naliases: [Olympus]\n---\n# Vision\nA thoughtful morning brief.\n").unwrap();
            fs::write(vault.join("08 - Daily Briefs/Sessions/handoff.md"), "---\nschema_version: 1\nrecord_id: external-handoff\ntype: session-record\nproject_ids: [olympus]\nrecorded_at: '2026-12-07T12:00:00Z'\nauthor: Codex\n---\n# Morning brief preferences\nKevin wants conversational delivery. Personal obligations outrank Olympus build bookkeeping.\n").unwrap();
            fs::write(vault.join("08 - Daily Briefs/Sessions/excluded.md"), "---\nrecord_id: excluded\ntype: session-record\nproject_ids: [olympus]\nmemory_exclude: true\n---\nmorning brief preferences EXCLUDED_SENTINEL\n").unwrap();
            let service = MemoryService::start(vault.clone(), root.join("index.sqlite"));
            let fixture = Self { root, vault, service: Some(service) };
            fixture.wait_for("external-handoff");
            fixture
        }
        fn reader(&self) -> MemoryReader { self.service.as_ref().unwrap().reader() }
        fn wait_for(&self, id: &str) {
            let deadline = Instant::now() + Duration::from_secs(10);
            while !self.reader().query(&Query { question: "morning brief preferences priorities".into(), active_project: Some("olympus".into()), recent_questions: vec![] }).sources.iter().any(|s| s.record.id == id) {
                assert!(Instant::now() < deadline, "index did not observe {id}");
                std::thread::sleep(Duration::from_millis(20));
            }
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            drop(self.service.take());
            let (Ok(root), Ok(temp)) = (self.root.canonicalize(), std::env::temp_dir().canonicalize()) else { return };
            if !root.starts_with(temp) || !root.file_name().is_some_and(|n| n.to_string_lossy().starts_with("olympus-preference-test-")) { return; }
            for _ in 0..40 { if fs::remove_dir_all(&root).is_ok() { return; } std::thread::sleep(Duration::from_millis(25)); }
        }
    }

    #[test]
    fn reconciliation_keeps_changed_sources_and_whole_correction_chains() {
        let f = Fixture::new();
        let original = PreferenceContext::capture(&f.reader(), true).unwrap().unwrap().packet;
        let handoff = original.sources.iter().find(|s| s.record.id == "external-handoff").unwrap().clone();
        let mut project = original.sources.iter().find(|s| s.record.kind == "project").unwrap().clone();
        project.record.derived_from.push(handoff.record.id.clone());
        project.record.source_revisions.insert(handoff.record.id.clone(), handoff.record.revision.clone());
        let mut correction = handoff.clone();
        correction.record.id = "new-correction".into();
        correction.record.revision = "correction-revision".into();
        correction.record.corrects = vec![handoff.record.id.clone()];
        let mut packet = original.clone();
        packet.sources = vec![project.clone(), handoff.clone(), correction.clone()];
        omit_reconciled_history(&mut packet);
        assert_eq!(packet.sources.len(), 3, "an unincorporated correction keeps its entire evidence chain");
        project.record.derived_from.push(correction.record.id.clone());
        project.record.source_revisions.insert(correction.record.id.clone(), correction.record.revision.clone());
        packet.sources = vec![project.clone(), handoff.clone(), correction.clone()];
        omit_reconciled_history(&mut packet);
        assert_eq!(packet.sources.len(), 1, "fully incorporated history gives way to the current view");
        let mut changed = handoff.clone();
        changed.record.revision = "new-original-revision".into();
        packet.sources = vec![project.clone(), changed, correction];
        omit_reconciled_history(&mut packet);
        assert_eq!(packet.sources.len(), 3, "a changed original revives the whole evidence chain");
        project.record.derived_from.clear();
        packet.sources = vec![project, handoff];
        omit_reconciled_history(&mut packet);
        assert_eq!(packet.sources.len(), 2, "a hash alone is not an incorporation claim");
    }

    #[test]
    fn reconciled_preferences_do_not_reinject_their_old_session_text() {
        use sha2::{Digest, Sha256};
        let f = Fixture::new();
        let source = f.vault.join("08 - Daily Briefs/Sessions/handoff.md");
        let revision = format!("{:x}", Sha256::digest(fs::read(&source).unwrap()));
        let project = format!("---\nschema_version: 1\nrecord_id: reconciled-project\nproject_id: olympus\ntitle: Olympus\ntype: project\naliases: [Olympus]\nderived_from: [external-handoff]\nsource_revisions: {{external-handoff: {revision}}}\n---\n# Morning brief preferences priorities\nCurrent priority: conversational delivery and personal consequences.\n");
        fs::write(f.vault.join("01 - Projects/Olympus.md"), project).unwrap();
        f.wait_for("reconciled-project");
        let context = PreferenceContext::capture(&f.reader(), true).unwrap().unwrap();
        assert!(context.packet.sources.iter().any(|s| s.record.id == "reconciled-project"));
        assert!(!context.packet.sources.iter().any(|s| s.record.id == "external-handoff"), "the current reconciled view should not carry the same old session again");
        context.validate(&f.reader(), true).unwrap();
        fs::write(source, "changed preference").unwrap();
        assert!(context.validate(&f.reader(), true).is_err(), "omitted history remains a source-revision dependency");
    }

    #[test]
    fn preference_context_reads_shared_handoff_and_respects_memory_off() {
        let f = Fixture::new();
        assert!(PreferenceContext::capture(&f.reader(), false).unwrap().is_none());
        let context = PreferenceContext::capture(&f.reader(), true).unwrap().expect("shared preference evidence missing");
        assert!(context.packet.sources.iter().any(|s| s.record.id == "external-handoff" && s.excerpt.contains("conversational")));
        assert!(!context.packet.json().contains("EXCLUDED_SENTINEL"));
        assert!(!context.packet.json().contains("UNRELATED_PRIVATE_RESEARCH_SENTINEL"), "global research is not briefing preference evidence");
        context.validate(&f.reader(), true).unwrap();
        assert!(context.validate(&f.reader(), false).is_err(), "a mid-run disable must prevent use");
    }

    #[test]
    fn preference_context_rejects_changed_or_deleted_source() {
        for delete in [false, true] {
            let f = Fixture::new();
            let context = PreferenceContext::capture(&f.reader(), true).unwrap().unwrap();
            let source = f.vault.join("08 - Daily Briefs/Sessions/handoff.md");
            if delete { fs::remove_file(source).unwrap(); } else { fs::write(source, "changed preference").unwrap(); }
            assert!(context.validate(&f.reader(), true).is_err());
        }
    }

    #[test]
    fn preference_context_rejects_a_newly_indexed_correction() {
        let f = Fixture::new();
        let context = PreferenceContext::capture(&f.reader(), true).unwrap().unwrap();
        fs::write(f.vault.join("08 - Daily Briefs/Sessions/correction.md"), "---\nschema_version: 1\nrecord_id: preference-correction\ntype: session-record\nproject_ids: [olympus]\ncorrects: [external-handoff]\nrecorded_at: '2026-12-07T13:00:00Z'\n---\n# Morning brief preferences\nKevin changed the relative priorities for his morning brief.\n").unwrap();
        f.wait_for("preference-correction");
        assert!(context.validate(&f.reader(), true).is_err(), "new correction requires a fresh synthesis");
    }

    #[test]
    fn preference_context_omits_a_bundle_with_an_ineligible_correction() {
        let f = Fixture::new();
        fs::write(f.vault.join("02 - Research/correction.md"), "---\nschema_version: 1\nrecord_id: research-correction\ntype: research\ntags: [olympus/research]\nproject_ids: [unrelated]\ncorrects: [external-handoff]\n---\n# Morning brief preferences\nPRIVATE_CORRECTION_SENTINEL\n").unwrap();
        f.wait_for("research-correction");
        let context = PreferenceContext::capture(&f.reader(), true).unwrap().unwrap();
        assert!(!context.packet.json().contains("PRIVATE_CORRECTION_SENTINEL"));
        assert!(!context.packet.sources.iter().any(|s| s.record.id == "external-handoff"), "do not serve an original after dropping its correction");
    }

    #[test]
    fn preference_context_omits_a_whole_transitive_correction_bundle() {
        let f = Fixture::new();
        fs::write(f.vault.join("08 - Daily Briefs/Sessions/correction.md"), "---\nschema_version: 1\nrecord_id: middle-correction\ntype: session-record\nproject_ids: [olympus]\ncorrects: [external-handoff]\n---\n# Morning brief preferences\nThe earlier preference is corrected.\n").unwrap();
        fs::write(f.vault.join("02 - Research/correction.md"), "---\nschema_version: 1\nrecord_id: research-correction\ntype: research\ntags: [olympus/research]\nproject_ids: [unrelated]\ncorrects: [middle-correction]\n---\n# Morning brief preferences\nPRIVATE_CORRECTION_SENTINEL\n").unwrap();
        f.wait_for("research-correction");
        let context = PreferenceContext::capture(&f.reader(), true).unwrap().unwrap();
        assert!(!context.packet.sources.iter().any(|s| matches!(s.record.id.as_str(), "external-handoff" | "middle-correction" | "research-correction")), "the full correction chain must be omitted");
        assert!(context.packet.sources.iter().any(|s| s.record.id == "project-olympus"), "unaffected evidence remains available");
        context.validate(&f.reader(), true).unwrap();
    }

    #[test]
    fn preference_context_does_not_follow_an_unrelated_project_alias() {
        let f = Fixture::new();
        fs::write(f.vault.join("01 - Projects/Other.md"), "---\nschema_version: 1\nrecord_id: project-other\nproject_id: other\ntitle: Other\ntype: project\naliases: [morning]\n---\n# Morning brief preferences priorities\nPRIVATE_ALIAS_SENTINEL\n").unwrap();
        f.wait_for("project-other");
        let context = PreferenceContext::capture(&f.reader(), true).unwrap().unwrap();
        assert!(context.packet.sources.is_empty());
        assert!(!context.packet.json().contains("PRIVATE_ALIAS_SENTINEL"));
        assert!(context.packet.scope.is_empty());
    }
}
