//! Instant search over every file and folder the last scan saw.
//!
//! Each scan writes a name list next to its saved result (`C.names`). It is plain text, one folder block at a time:
//! `\u{1}<folder path>\t<bytes under it>\n` then `<bytes>\t<file name>\n` for each file directly in that folder.
//! The list is loaded once and kept in memory; searching it is a straight pass, which takes milliseconds.

use serde::Serialize;
use std::path::{Path, PathBuf, MAIN_SEPARATOR};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;

/// Appends one folder's block. Names with a tab or newline in them are left out (they can't be written safely).
pub fn push_block(out: &mut String, folder: &Path, folder_bytes: u64, files: &[(String, u64)]) {
    let p = folder.to_string_lossy();
    if p.contains('\n') || p.contains('\t') {
        return;
    }
    out.push('\u{1}');
    out.push_str(&p);
    out.push('\t');
    out.push_str(&folder_bytes.to_string());
    out.push('\n');
    for (n, s) in files {
        if n.contains('\n') || n.contains('\t') {
            continue;
        }
        out.push_str(&s.to_string());
        out.push('\t');
        out.push_str(n);
        out.push('\n');
    }
}

struct Entry {
    low: String,
    name: String,
    size: u64,
    dir: bool,
    /// index of the folder it is in (for a folder: its parent block is unknown, so its own block)
    folder: u32,
}

pub struct Index {
    folders: Vec<String>,
    entries: Vec<Entry>,
}

impl Index {
    pub fn parse(text: &str) -> Index {
        let mut folders: Vec<String> = Vec::new();
        let mut entries = Vec::new();
        for line in text.split('\n') {
            if let Some(rest) = line.strip_prefix('\u{1}') {
                let (p, s) = rest.rsplit_once('\t').unwrap_or((rest, "0"));
                folders.push(p.to_string());
                let name = Path::new(p).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| p.to_string());
                entries.push(Entry { low: name.to_lowercase(), name, size: s.parse().unwrap_or(0), dir: true, folder: folders.len() as u32 - 1 });
            } else if let Some((s, n)) = line.split_once('\t') {
                if folders.is_empty() {
                    continue;
                }
                entries.push(Entry { low: n.to_lowercase(), name: n.to_string(), size: s.parse().unwrap_or(0), dir: false, folder: folders.len() as u32 - 1 });
            }
        }
        Index { folders, entries }
    }
    pub fn len(&self) -> usize {
        self.entries.len()
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Hit {
    /// full path
    pub p: String,
    /// size in MB
    pub s: f64,
    /// true for a folder
    pub d: bool,
}

#[derive(Default, Debug, PartialEq)]
pub struct Query {
    pub words: Vec<String>,
    pub ext: Option<String>,
    pub gt: Option<u64>,
    pub lt: Option<u64>,
}

/// Same rules as the search box: words, `ext:mp4`, `size:>1gb`, `size:<20mb`.
pub fn parse_query(q: &str) -> Query {
    let mut out = Query::default();
    for t in q.to_lowercase().split_whitespace() {
        if let Some(e) = t.strip_prefix("ext:") {
            out.ext = Some(e.trim_start_matches('.').to_string());
        } else if let Some(rest) = t.strip_prefix("size:") {
            let (op, num) = rest.split_at(rest.len().min(1));
            let (digits, unit): (String, String) = num.chars().partition(|c| c.is_ascii_digit() || *c == '.');
            let v: f64 = digits.parse().unwrap_or(0.0);
            let mult = match unit.as_str() {
                "gb" => 1024.0 * 1024.0 * 1024.0,
                "kb" => 1024.0,
                _ => 1024.0 * 1024.0,
            };
            let b = (v * mult) as u64;
            match op {
                ">" => out.gt = Some(b),
                "<" => out.lt = Some(b),
                _ => out.words.push(t.to_string()),
            }
        } else {
            out.words.push(t.to_string());
        }
    }
    out
}

pub fn search(ix: &Index, q: &str, limit: usize) -> Vec<Hit> {
    let q = parse_query(q);
    if q.words.is_empty() && q.ext.is_none() && q.gt.is_none() && q.lt.is_none() {
        return Vec::new();
    }
    let dot_ext = q.ext.as_ref().map(|e| format!(".{}", e));
    let mut hits: Vec<&Entry> = ix
        .entries
        .iter()
        .filter(|e| {
            q.words.iter().all(|w| e.low.contains(w.as_str()))
                && dot_ext.as_ref().map_or(true, |x| !e.dir && e.low.ends_with(x.as_str()))
                && q.gt.map_or(true, |g| e.size > g)
                && q.lt.map_or(true, |l| e.size < l)
        })
        .collect();
    hits.sort_by(|a, b| b.size.cmp(&a.size));
    hits.truncate(limit);
    hits.into_iter()
        .map(|e| {
            let f = &ix.folders[e.folder as usize];
            let p = if e.dir {
                f.clone()
            } else if f.ends_with(MAIN_SEPARATOR) {
                format!("{}{}", f, e.name)
            } else {
                format!("{}{}{}", f, MAIN_SEPARATOR, e.name)
            };
            Hit { p, s: crate::scan::mb(e.size), d: e.dir }
        })
        .collect()
}

/// The loaded list, kept until the file on disk changes (a new scan).
static LOADED: Mutex<Option<(PathBuf, SystemTime, Arc<Index>)>> = Mutex::new(None);

pub fn load(file: &Path) -> Result<Arc<Index>, String> {
    let when = std::fs::metadata(file).and_then(|m| m.modified()).map_err(|_| "no-index".to_string())?;
    if let Some((p, t, ix)) = LOADED.lock().unwrap().as_ref() {
        if p == file && *t == when {
            return Ok(ix.clone());
        }
    }
    let text = std::fs::read_to_string(file).map_err(|_| "no-index".to_string())?;
    let ix = Arc::new(Index::parse(&text));
    *LOADED.lock().unwrap() = Some((file.to_path_buf(), when, ix.clone()));
    Ok(ix)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sample() -> Index {
        let s = MAIN_SEPARATOR;
        let mut t = String::new();
        push_block(&mut t, Path::new(&format!("{s}root{s}Videos")), 3_000_000_000, &[("Holiday.MP4".into(), 2_000_000_000), ("clip.mov".into(), 1_000_000_000)]);
        push_block(&mut t, Path::new(&format!("{s}root{s}Docs")), 30_000, &[("Invoice March.pdf".into(), 20_000), ("bad\tname".into(), 5), ("notes.txt".into(), 10_000)]);
        Index::parse(&t)
    }
    #[test]
    fn finds_any_file_by_words_case_blind() {
        let s = MAIN_SEPARATOR;
        let h = search(&sample(), "invoice MARCH", 10);
        assert_eq!(h, vec![Hit { p: format!("{s}root{s}Docs{s}Invoice March.pdf"), s: crate::scan::mb(20_000), d: false }]);
    }
    #[test]
    fn ext_and_size_filters() {
        let h = search(&sample(), "ext:mp4", 10);
        assert_eq!(h.len(), 1);
        assert!(h[0].p.ends_with("Holiday.MP4"));
        let big = search(&sample(), "size:>1.5gb", 10);
        assert_eq!(big.iter().map(|x| x.d).collect::<Vec<_>>(), vec![true, false]); // the folder, then the file
    }
    #[test]
    fn folders_are_found_and_biggest_comes_first() {
        let h = search(&sample(), "o", 10);
        assert!(h[0].d && h[0].p.ends_with("Videos"));
        assert!(h.windows(2).all(|w| w[0].s >= w[1].s));
    }
    #[test]
    fn skips_unsafe_names_and_empty_queries() {
        let ix = sample();
        assert_eq!(ix.len(), 6); // 2 folders + 4 files, the tab name left out
        assert!(search(&ix, "   ", 10).is_empty());
    }
    #[test]
    fn query_parsing() {
        let q = parse_query("Report ext:.PDF size:<20mb");
        assert_eq!(q.words, vec!["report".to_string()]);
        assert_eq!(q.ext.as_deref(), Some("pdf"));
        assert_eq!(q.lt, Some(20 * 1024 * 1024));
    }
}
