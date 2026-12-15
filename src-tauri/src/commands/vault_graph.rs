//! The vault's link structure, as a graph rooted at the declared projects.
//!
//! Radius in the instrument means distance from active work, so this returns a
//! hop distance per note rather than positions — layout is the frontend's job
//! and must stay deterministic. Nothing here is force-directed: the same vault
//! has to produce the same picture tomorrow.

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[path = "orbit_metadata.rs"]
mod orbit_metadata;

use super::get_vault_path;
use super::project_notes::load_project_notes;

/// Hop view ceiling. Orbit can restore a bounded set of declared records
/// separately without changing the original graph's radius or counts.
const NODE_CAP: usize = 120;

/// A note in this scan's hop view. No body text crosses this boundary.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphNode {
    /// Vault-relative path, forward-slashed. Stable, so layout ordering is too.
    pub id: String,
    pub title: String,
    pub folder: String,
    /// Hops from the nearest declared project. `None` means unreachable — an
    /// orphan, which is the rim and the point of the whole view.
    pub hop: Option<u32>,
    pub is_project: bool,
    pub degree: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultGraph {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
    /// Presentation-only links. The hop graph keeps its original scope and cap.
    #[serde(default)]
    pub orbit: orbit_metadata::OrbitMetadata,
    /// Declared project notes — the graph's anchors.
    pub project_count: u32,
    /// Anchors that actually have an edge.
    ///
    /// This, not `project_count`, is what the render gate reads. Counting
    /// anchors alone let a newly written project note — which links to nothing
    /// yet — switch the graph on as a bare dot beside the real cluster, which
    /// is precisely the empty picture the gate exists to prevent. An anchor
    /// with no edges is not a graph, it is a node.
    pub connected_project_count: u32,
    /// Notes exactly one hop out. Global, so it says nothing about whether any
    /// *particular* anchor is connected — see above.
    pub hop_one_count: u32,
    /// Nodes the cap removed. Surfaced, never silent — a truncated view that
    /// looks complete is the failure this project keeps designing against.
    pub dropped: u32,
    /// Files excluded as scaffolding, for the same reason.
    pub excluded_scaffold: u32,
    /// Link targets that resolved to nothing. Not nodes; counted so a vault
    /// full of dead links is visible rather than merely absent.
    pub broken_links: u32,
    /// Reachable, non-project notes removed by `NODE_CAP`.
    pub dropped_linked: u32,
}

fn relative(vault: &Path, path: &Path) -> String {
    path.strip_prefix(vault)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

/// Directories whose shape is duplicated elsewhere in the vault.
///
/// This is what "instantiated from a template" looks like on disk. These files
/// carry no frontmatter and no marker, and only 4 of 16 are still byte-identical
/// to their originals, so neither a `type:` field nor a content hash finds them.
/// What *is* reliable is that a template and its instances share a child-folder
/// shape, and that shape appears more than once.
///
/// Named folders were the alternative and were rejected: the rule has to keep
/// working when a third scaffold folder appears, without anyone editing a list.
fn scaffold_roots(vault: &Path) -> HashSet<PathBuf> {
    let mut by_shape: HashMap<String, Vec<PathBuf>> = HashMap::new();
    // Chat notes' year and month folders could otherwise share a shape with a
    // real folder and hide it as scaffolding.
    let chats = vault.join(super::chat_memory::CHATS_FOLDER);

    for entry in WalkDir::new(vault)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| !e.file_name().to_string_lossy().starts_with('.') && e.path() != chats)
        .flatten()
    {
        if !entry.file_type().is_dir() {
            continue;
        }

        let Ok(children) = fs::read_dir(entry.path()) else {
            continue;
        };

        let mut names: Vec<String> = children
            .flatten()
            .filter(|child| child.file_type().map(|t| t.is_dir()).unwrap_or(false))
            .map(|child| child.file_name().to_string_lossy().to_string())
            .filter(|name| !name.starts_with('.'))
            .collect();

        // An empty shape is every leaf folder in the vault; it would match
        // everything and exclude the library wholesale.
        if names.is_empty() {
            continue;
        }

        names.sort();
        by_shape
            .entry(names.join("|"))
            .or_default()
            .push(entry.path().to_path_buf());
    }

    by_shape
        .into_values()
        .filter(|dirs| dirs.len() > 1)
        .flatten()
        .collect()
}

/// Scaffolding is excluded because it was never meant to link. Debris — a test
/// entry, a stray README in a research folder — is *kept*: a file that should
/// not be there is a real finding, and the rim exists to show it.
fn is_scaffold(vault: &Path, path: &Path, roots: &HashSet<PathBuf>) -> bool {
    if roots.iter().any(|root| path.starts_with(root)) {
        return true;
    }

    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    let _ = vault;
    name.contains("template")
}

fn extract_links(content: &str) -> Vec<String> {
    let mut targets = Vec::new();
    let bytes = content.as_bytes();
    let mut index = 0;

    while index + 1 < bytes.len() {
        if bytes[index] == b'[' && bytes[index + 1] == b'[' {
            if let Some(end) = content[index + 2..].find("]]") {
                let raw = &content[index + 2..index + 2 + end];
                // `[[Note|alias]]` and `[[Note#heading]]` both point at `Note`.
                let target = raw
                    .split('|')
                    .next()
                    .unwrap_or(raw)
                    .split('#')
                    .next()
                    .unwrap_or(raw)
                    .trim()
                    .to_string();
                if !target.is_empty() {
                    targets.push(target);
                }
                index += end + 4;
                continue;
            }
        }
        index += 1;
    }

    targets
}

// Try a vault path first. Bare names and shortened paths must be unique.
// A "." can be part of a title. Only ".md" is a note extension.
fn note_key(target: &str) -> String {
    let key = target.trim().replace('\\', "/").to_lowercase();
    key.strip_suffix(".md").unwrap_or(&key).to_owned()
}

#[derive(Default)]
struct Destinations {
    exact: HashMap<String, usize>,
    suffix: HashMap<String, Option<usize>>,
}
impl Destinations {
    fn insert(&mut self, path: &str, index: usize) {
        let name = note_key(path);
        self.exact.insert(name.clone(), index);
        let mut tail = name.as_str();
        loop {
            self.suffix
                .entry(tail.to_owned())
                .and_modify(|value| *value = None)
                .or_insert(Some(index));
            let Some((_, rest)) = tail.split_once('/') else {
                break;
            };
            tail = rest;
        }
    }
    fn resolve(&self, target: &str) -> Option<usize> {
        let name = note_key(target);
        if name.contains('/') {
            if let Some(index) = self.exact.get(&name) {
                return Some(*index);
            }
        }
        self.suffix.get(&name).copied().flatten()
    }
}

pub fn build_vault_graph() -> Result<VaultGraph, String> {
    let vault = get_vault_path();
    if !vault.exists() {
        return Err(format!("Vault path does not exist: {}", vault.display()));
    }

    let project_paths: HashSet<String> = load_project_notes()
        .note_paths()
        .into_iter()
        .map(|p| p.to_string())
        .collect();

    build_vault_graph_at(vault, project_paths)
}

fn build_vault_graph_at(
    vault: PathBuf,
    project_paths: HashSet<String>,
) -> Result<VaultGraph, String> {
    let roots = scaffold_roots(&vault);
    let mut files: Vec<PathBuf> = Vec::new();
    let mut excluded_scaffold = 0u32;

    // Chat notes are records of conversations, not knowledge structure: one per
    // chat, rarely linked, they would fill the graph with unconnected points.
    let chats = vault.join(super::chat_memory::CHATS_FOLDER);
    for entry in WalkDir::new(&vault)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| !e.file_name().to_string_lossy().starts_with('.') && e.path() != chats)
        .flatten()
    {
        let path = entry.path();
        if !entry.file_type().is_file() || path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }

        if is_scaffold(&vault, path, &roots) {
            excluded_scaffold += 1;
            continue;
        }

        files.push(path.to_path_buf());
    }

    // Stable ordering, so the layout the frontend derives is stable too.
    files.sort();

    let mut destinations = Destinations::default();
    let mut inventory = orbit_metadata::Inventory::default();
    for (index, path) in files.iter().enumerate() {
        destinations.insert(&relative(&vault, path), index);
    }

    let mut adjacency: Vec<HashSet<usize>> = vec![HashSet::new(); files.len()];
    let mut edges: Vec<GraphEdge> = Vec::new();
    let mut broken_links = 0u32;
    let mut seen_edges: HashSet<(usize, usize)> = HashSet::new();

    for (index, path) in files.iter().enumerate() {
        // Correctness beats a five-minute scan optimization. Reading the file
        // on every scan makes link removal authoritative even on filesystems
        // with coarse mtimes: this graph is derived, never accumulated.
        let targets = match fs::read_to_string(path) {
            Ok(content) => {
                inventory.observe(&relative(&vault, path), content.as_bytes());
                extract_links(&content)
            }
            Err(_) => Vec::new(),
        };

        for target in &targets {
            match destinations.resolve(target) {
                // Unresolved references can include folders, other asset
                // types, excluded notes and ambiguous names.
                None => broken_links += 1,
                Some(other) if other != index => {
                    adjacency[index].insert(other);
                    adjacency[other].insert(index);
                    let key = (index.min(other), index.max(other));
                    if seen_edges.insert(key) {
                        edges.push(GraphEdge {
                            from: relative(&vault, &files[index]),
                            to: relative(&vault, &files[other]),
                        });
                    }
                }
                Some(_) => {}
            }
        }
    }

    let mut hops: Vec<Option<u32>> = vec![None; files.len()];
    let mut queue: VecDeque<usize> = VecDeque::new();
    for (index, path) in files.iter().enumerate() {
        if project_paths.contains(&relative(&vault, path)) {
            hops[index] = Some(0);
            queue.push_back(index);
        }
    }

    while let Some(index) = queue.pop_front() {
        let depth = hops[index].unwrap_or(0);
        let neighbours: Vec<usize> = adjacency[index].iter().copied().collect();
        for other in neighbours {
            if hops[other].is_none() {
                hops[other] = Some(depth + 1);
                queue.push_back(other);
            }
        }
    }

    let mut nodes: Vec<GraphNode> = files
        .iter()
        .enumerate()
        .map(|(index, path)| {
            let id = relative(&vault, path);
            GraphNode {
                title: path
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| id.clone()),
                folder: id.split('/').next().unwrap_or("").to_string(),
                hop: hops[index],
                is_project: project_paths.contains(&id),
                degree: adjacency[index].len() as u32,
                id,
            }
        })
        .collect();

    let project_count = nodes.iter().filter(|n| n.is_project).count() as u32;
    let connected_project_count = nodes
        .iter()
        .filter(|n| n.is_project && n.degree > 0)
        .count() as u32;
    let hop_one_count = nodes.iter().filter(|n| n.hop == Some(1)).count() as u32;

    // Past the cap, the furthest go first and the least connected go next —
    // dropping the periphery rather than the structure.
    let hop_by_id: HashMap<String, Option<u32>> = nodes
        .iter()
        .map(|node| (node.id.clone(), node.hop))
        .collect();
    let mut protected: HashSet<String> = nodes
        .iter()
        .filter(|node| node.is_project)
        .map(|node| node.id.clone())
        .collect();
    for project in nodes.iter().filter(|node| node.is_project) {
        let mut direct: Vec<String> = edges
            .iter()
            .filter_map(|edge| {
                if edge.from == project.id && hop_by_id.get(&edge.to) == Some(&Some(1)) {
                    Some(edge.to.clone())
                } else if edge.to == project.id && hop_by_id.get(&edge.from) == Some(&Some(1)) {
                    Some(edge.from.clone())
                } else {
                    None
                }
            })
            .collect();
        direct.sort();
        if let Some(first) = direct.first() {
            protected.insert(first.clone());
        }
    }

    let mut dropped = 0u32;
    let mut dropped_linked = 0u32;
    if nodes.len() > NODE_CAP {
        nodes.sort_by(|a, b| {
            let rank = |n: &GraphNode| n.hop.unwrap_or(u32::MAX);
            protected
                .contains(&b.id)
                .cmp(&protected.contains(&a.id))
                .then(rank(a).cmp(&rank(b)))
                // Keep sparse footholds before dense clusters. A connected
                // project must not vanish because it is only beginning.
                .then(a.degree.cmp(&b.degree))
                .then(a.id.cmp(&b.id))
        });
        dropped = (nodes.len() - NODE_CAP) as u32;
        dropped_linked = nodes[NODE_CAP..]
            .iter()
            .filter(|node| !node.is_project && node.hop.is_some())
            .count() as u32;
        nodes.truncate(NODE_CAP);
    }

    let orbit = inventory.project(&nodes, &edges, dropped);
    let kept: HashSet<&String> = nodes.iter().map(|n| &n.id).collect();
    let edges = edges
        .into_iter()
        .filter(|edge| kept.contains(&edge.from) && kept.contains(&edge.to))
        .collect();

    nodes.sort_by(|a, b| a.id.cmp(&b.id));

    Ok(VaultGraph {
        nodes,
        edges,
        orbit,
        project_count,
        connected_project_count,
        hop_one_count,
        dropped,
        dropped_linked,
        excluded_scaffold,
        broken_links,
    })
}

#[tauri::command]
pub async fn fetch_vault_graph() -> Result<VaultGraph, String> {
    tauri::async_runtime::spawn_blocking(build_vault_graph)
        .await
        .map_err(|error| format!("Vault graph scan panicked: {error}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_vault(name: &str) -> (PathBuf, HashSet<String>) {
        let vault =
            std::env::temp_dir().join(format!("olympus-vault-graph-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&vault);
        fs::create_dir_all(vault.join("01 - Projects")).unwrap();
        fs::create_dir_all(vault.join("02 - Research")).unwrap();
        let project = "01 - Projects/Project Alpha.md".to_string();
        (vault, HashSet::from([project]))
    }

    fn connected_notes(graph: &VaultGraph) -> HashSet<String> {
        graph
            .nodes
            .iter()
            .filter(|node| !node.is_project && node.hop.is_some())
            .map(|node| node.id.clone())
            .collect()
    }

    #[test]
    fn chat_notes_are_not_graph_nodes() {
        let (vault, projects) = temp_vault("chats");
        fs::write(vault.join("01 - Projects/Project Alpha.md"), "# Alpha\n").unwrap();
        let chats = vault.join("10 - Conversations/2026/10");
        fs::create_dir_all(&chats).unwrap();
        fs::write(
            chats.join("2026-10-13 Plan the week a1b2c3.md"),
            "[[Project Alpha]]\n",
        )
        .unwrap();
        let graph = build_vault_graph_at(vault.clone(), projects).unwrap();
        assert!(graph
            .nodes
            .iter()
            .all(|node| !node.id.starts_with("10 - Conversations/")));
        fs::remove_dir_all(&vault).ok();
    }

    #[test]
    fn orbit_links_require_unambiguous_destinations() {
        let (vault, projects) = temp_vault("orbit-resolution");
        fs::write(vault.join("01 - Projects/Project Alpha.md"),
            "[[Same]] [[wrong/Same]] [[02 - Research/Same.md|source]] [[Build 2.5]] [[Diagram.canvas]]").unwrap();
        for name in [
            "01 - Projects/Same.md",
            "02 - Research/Same.md",
            "Build 2.md",
            "Build 2.5.md",
            "Diagram.md",
        ] {
            fs::write(vault.join(name), "plain").unwrap();
        }
        let graph = build_vault_graph_at(vault.clone(), projects).unwrap();
        assert_eq!(
            connected_notes(&graph),
            HashSet::from([
                "02 - Research/Same.md".to_string(),
                "Build 2.5.md".to_string()
            ])
        );
        assert_eq!(graph.broken_links, 3);
        let _ = fs::remove_dir_all(vault);
    }

    #[test]
    fn orbit_recovers_declared_sessions_beyond_the_hop_cap() {
        let (vault, mut projects) = temp_vault("orbit-session");
        for name in ["Alpha", "Beta"] {
            let path = format!("01 - Projects/Project {name}.md");
            projects.insert(path.clone());
            fs::write(
                vault.join(path),
                format!("---\ntype: project\nproject_id: {name}\naliases: [Both]\n---\n"),
            )
            .unwrap();
        }
        for n in 0..NODE_CAP {
            fs::write(vault.join(format!("02 - Research/Test {n}.md")), "plain").unwrap();
        }
        let sessions = "08 - Daily Briefs/Sessions";
        fs::create_dir_all(vault.join(sessions)).unwrap();
        for (id, metadata) in [
            ("one", "project_ids: [alpha]"),
            (
                "two",
                "project_ids: [Beta, Alpha]\ncorrects: [one]\nrecorded_at: '2026-12-14'",
            ),
            ("ambiguous", "project: Both"),
            ("skip", "memory_exclude: true\nproject: Alpha"),
            ("missing", "project: Missing"),
        ] {
            fs::write(vault.join(format!("{sessions}/{id}.md")), format!(
                "---\ntype: session-record\nschema_version: 1\nrecord_id: {id}\ntitle: Saved {id}\n{metadata}\n---\nPRIVATE BODY")).unwrap();
        }
        let graph = build_vault_graph_at(vault.clone(), projects).unwrap();
        assert_eq!(graph.nodes.len(), NODE_CAP);
        let data = serde_json::to_value(&graph).unwrap();
        let orbit = &data["orbit"];
        assert_eq!(orbit["notes"].as_array().unwrap().len(), 2);
        assert_eq!(orbit["notes"][0]["title"], "Saved two");
        assert_eq!(orbit["notes"][0]["excerptRevision"].as_str().unwrap().len(), 64);
        assert_eq!(
            orbit["notes"][0]["projectNotes"].as_array().unwrap().len(),
            2
        );
        assert_eq!(orbit["links"][0]["kind"], "corrects");
        assert_eq!(orbit["links"][0]["to"], format!("{sessions}/one.md"));
        assert_eq!(orbit["omitted"], graph.dropped - 2);
        assert!(!data.to_string().contains("PRIVATE BODY"));
        let _ = fs::remove_dir_all(vault);
    }

    #[test]
    fn extracts_plain_aliased_and_headed_links() {
        let links = extract_links("see [[Alpha]] and [[Beta|B]] and [[Gamma#Section]] end");
        assert_eq!(links, vec!["Alpha", "Beta", "Gamma"]);
    }

    #[test]
    fn ignores_unterminated_brackets() {
        assert!(extract_links("[[never closed").is_empty());
    }

    #[test]
    fn note_keys_preserve_folders_and_non_markdown_suffixes() {
        assert_eq!(
            note_key("02 - Research/Some Note.md"),
            "02 - research/some note"
        );
        assert_eq!(note_key("Olympus Map.canvas"), "olympus map.canvas");
    }

    #[test]
    fn a_new_link_lands_in_an_empty_project_and_persists_across_scans() {
        let (vault, projects) = temp_vault("new-link");
        let project = vault.join("01 - Projects/Project Alpha.md");
        let note = vault.join("02 - Research/New Knowledge.md");
        fs::write(&project, "# Project Alpha\n").unwrap();
        fs::write(&note, "# New Knowledge\n").unwrap();

        let empty = build_vault_graph_at(vault.clone(), projects.clone()).unwrap();
        assert!(connected_notes(&empty).is_empty());

        fs::write(&project, "# Project Alpha\n\n[[New Knowledge]]\n").unwrap();
        let landed = build_vault_graph_at(vault.clone(), projects.clone()).unwrap();
        assert_eq!(
            connected_notes(&landed),
            HashSet::from(["02 - Research/New Knowledge.md".to_string()])
        );

        let repeated = build_vault_graph_at(vault.clone(), projects).unwrap();
        assert_eq!(connected_notes(&repeated), connected_notes(&landed));
        let _ = fs::remove_dir_all(vault);
    }

    #[test]
    fn removing_a_link_removes_exactly_that_connected_node() {
        let (vault, projects) = temp_vault("remove-link");
        let project = vault.join("01 - Projects/Project Alpha.md");
        fs::write(
            &project,
            "# Project Alpha\n\n[[Temporary Knowledge]]\n[[Stable Knowledge]]\n",
        )
        .unwrap();
        fs::write(
            vault.join("02 - Research/Temporary Knowledge.md"),
            "# Temporary\n",
        )
        .unwrap();
        fs::write(
            vault.join("02 - Research/Stable Knowledge.md"),
            "# Stable\n",
        )
        .unwrap();

        let before = build_vault_graph_at(vault.clone(), projects.clone()).unwrap();
        fs::write(&project, "# Project Alpha\n\n[[Stable Knowledge]]\n").unwrap();
        let after = build_vault_graph_at(vault.clone(), projects).unwrap();

        let removed: HashSet<String> = connected_notes(&before)
            .difference(&connected_notes(&after))
            .cloned()
            .collect();
        assert_eq!(
            removed,
            HashSet::from(["02 - Research/Temporary Knowledge.md".to_string()])
        );
        assert!(
            connected_notes(&after).contains("02 - Research/Stable Knowledge.md"),
            "an unrelated surviving link must remain connected"
        );
        let temporary = after
            .nodes
            .iter()
            .find(|node| node.id == "02 - Research/Temporary Knowledge.md")
            .expect("the file remains available to Research as an orphan");
        assert_eq!(temporary.hop, None);
        let _ = fs::remove_dir_all(vault);
    }

    #[test]
    fn one_note_linked_to_exactly_one_project_is_never_filtered() {
        let (vault, projects) = temp_vault("single-link");
        fs::write(
            vault.join("01 - Projects/Project Alpha.md"),
            "# Project Alpha\n\n[[Only Note]]\n",
        )
        .unwrap();
        fs::write(vault.join("02 - Research/Only Note.md"), "# Only\n").unwrap();

        let graph = build_vault_graph_at(vault.clone(), projects).unwrap();
        assert_eq!(
            connected_notes(&graph),
            HashSet::from(["02 - Research/Only Note.md".to_string()])
        );
        assert_eq!(graph.dropped_linked, 0);
        let _ = fs::remove_dir_all(vault);
    }

    #[test]
    fn cap_reports_every_linked_note_it_cannot_show() {
        let (vault, projects) = temp_vault("cap");
        let mut project = String::from("# Project Alpha\n\n");
        for index in 0..(NODE_CAP + 5) {
            project.push_str(&format!("[[Knowledge {index:03}]]\n"));
            fs::write(
                vault.join(format!("02 - Research/Knowledge {index:03}.md")),
                format!("# Knowledge {index:03}\n"),
            )
            .unwrap();
        }
        fs::write(vault.join("01 - Projects/Project Alpha.md"), project).unwrap();

        let graph = build_vault_graph_at(vault.clone(), projects).unwrap();
        assert_eq!(graph.nodes.len(), NODE_CAP);
        assert_eq!(graph.dropped, 6);
        assert_eq!(graph.dropped_linked, 6);
        assert!(
            graph
                .nodes
                .iter()
                .any(|node| node.id == "02 - Research/Knowledge 000.md"),
            "the protected sparse foothold must survive the cap"
        );
        let _ = fs::remove_dir_all(vault);
    }

    /// The real vault, printed. Asserts its own precondition so it cannot pass
    /// by scanning nothing — the failure mode five other debug tests had.
    #[test]
    fn debug_build_the_real_vault_graph() {
        let vault = get_vault_path();
        if !vault.exists() {
            eprintln!("[vault_graph] vault absent, skipping");
            return;
        }

        let graph = build_vault_graph().expect("graph builds");
        assert!(
            !graph.nodes.is_empty(),
            "the real vault produced no nodes, so this test asserted nothing"
        );

        eprintln!("=== VAULT GRAPH ===");
        eprintln!(
            "nodes={} edges={} projects={} connectedProjects={} hop1={} orphans={} scaffoldExcluded={} broken={} dropped={}",
            graph.nodes.len(),
            graph.edges.len(),
            graph.project_count,
            graph.connected_project_count,
            graph.hop_one_count,
            graph.nodes.iter().filter(|n| n.hop.is_none()).count(),
            graph.excluded_scaffold,
            graph.broken_links,
            graph.dropped
        );
        for node in graph.nodes.iter().filter(|n| n.hop.is_none()) {
            eprintln!("  orphan: {}", node.id);
        }
        eprintln!("=== END ===");
    }

    /// Dumps the real payload as the JSON the webview would receive.
    ///
    /// The frontend has no test runner, but Vite serves its modules, so pure
    /// code can be imported and exercised straight from the browser console.
    /// This is what feeds that harness real topology instead of a synthetic
    /// guess at it — `layoutVaultGraph` gets checked against the actual vault
    /// rather than against a shape someone invented to match their own code.
    #[test]
    fn debug_dump_the_real_vault_graph_as_json() {
        let vault = get_vault_path();
        if !vault.exists() {
            eprintln!("[vault_graph] vault absent, skipping");
            return;
        }

        let graph = build_vault_graph().expect("graph builds");
        assert!(
            !graph.nodes.is_empty(),
            "the real vault produced no nodes, so this test asserted nothing"
        );

        eprintln!("=== VAULT GRAPH JSON ===");
        eprintln!("{}", serde_json::to_string(&graph).expect("serialises"));
        eprintln!("=== END JSON ===");
    }
}
