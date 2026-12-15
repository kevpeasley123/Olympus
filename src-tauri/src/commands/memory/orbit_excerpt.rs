//! One local quotation on explicit inspection. The caller cannot supply a
//! path, search the vault, or request alternate offsets from this command.
use super::{index, record};
use rusqlite::Connection;
use serde::Serialize;
use std::path::Path;

impl record::Record {
    pub(in crate::commands) fn can_quote_in_orbit(&self) -> bool {
        !self.provisional
            && !self.historical
            && !self.path.starts_with("09 - System/")
            && matches!(
                self.kind.as_str(),
                "session" | "decision" | "research" | "reconciliation"
            )
    }
}

#[derive(Debug, Serialize)]
pub struct Excerpt {
    pub text: String,
    pub line: usize,
    pub truncated: bool,
}

pub(super) fn find(index: &Connection, vault: &Path, revision: &str) -> Option<Excerpt> {
    if revision.len() != 64 || !revision.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    // The index locates the record but supplies no text. A duplicate identity,
    // changed file or stale scan must not silently return a different source.
    let (path, id): (String, String) = index
        .query_row(
            "SELECT path,id FROM documents d
             WHERE valid=1 AND revision=?1
             AND kind IN ('session','decision','research','reconciliation')
             AND (SELECT COUNT(*) FROM documents WHERE id=d.id)=1",
            [revision],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .ok()?;
    let raw = index::read_source(vault, &path).ok()?;
    let r = record::parse(&path, &raw).ok()??.record;
    if r.id != id || r.revision != revision || !r.can_quote_in_orbit() {
        return None;
    }
    passage(std::str::from_utf8(&raw).ok()?)
}

// Keep exact source bytes. Prefer a sentence break in the available
// space, then the last whole word. A single unbroken token still has a cap.
fn natural_prefix(content: &str) -> &str {
    let mut sentence = None;
    let mut word = None;
    for (count, (i, ch)) in content.char_indices().enumerate() {
        if ch.is_whitespace() {
            let prefix = content[..i].trim_end();
            word = Some(prefix);
            let end = prefix.trim_end_matches(['"', '\'', '”', '’', ')', ']']);
            if count >= 24 && end.ends_with(['.', '?', '!']) {
                sentence = Some(prefix);
            }
        }
        if count == 200 {
            return sentence.or(word).unwrap_or(&content[..i]);
        }
    }
    content
}

// A short, literal excerpt from the beginning of a note. Keep its original
// line number. Skip headings, fenced examples, frontmatter and comments.
pub(super) fn passage(text: &str) -> Option<Excerpt> {
    let (_, body) = crate::commands::pantheon::split_frontmatter(text)?;
    let first = text[..text.len() - body.len()]
        .bytes()
        .filter(|b| *b == b'\n')
        .count()
        + 1;
    let mut fence = None;
    let mut comment = false;
    for (i, raw) in body.lines().take(80).enumerate() {
        let line = raw.trim();
        if let Some(marker) = fence {
            if line.starts_with(marker) {
                fence = None;
            }
            continue;
        }
        if comment || line.contains("<!--") {
            comment = !line.contains("-->");
            continue;
        }
        if line.starts_with("~~~") || line.starts_with("```") {
            fence = line.get(..3);
            continue;
        }
        if raw.starts_with("    ")
            || raw.starts_with('\t')
            || line.starts_with(['#', '|', '<', '!', '[', '>'])
        {
            continue;
        }
        let content = line
            .strip_prefix("- ")
            .or_else(|| line.strip_prefix("* "))
            .unwrap_or(line)
            .trim_start();
        if !content.chars().any(char::is_alphanumeric) {
            continue;
        }
        let prefix = natural_prefix(content);
        return Some(Excerpt {
            text: prefix.into(),
            line: first + i,
            truncated: prefix.len() < content.len(),
        });
    }
    None
}
