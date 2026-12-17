use crate::error::Result;
use crate::paths;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::LazyLock;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Entry {
    file: String,
    size: u64,
    mime: String,
    used: u64,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pinned: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub max_cache: u64,
    pub max_downloads: u64,
    pub download_liked: bool,
}

const GB: u64 = 1024 * 1024 * 1024;

impl Default for Settings {
    fn default() -> Self {
        Self { max_cache: 3 * GB, max_downloads: 5 * GB, download_liked: false }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub max_cache: Option<u64>,
    pub max_downloads: Option<u64>,
    pub download_liked: Option<bool>,
}

struct State {
    index: HashMap<String, Entry>,
    settings: Settings,
}

fn dir() -> PathBuf {
    paths::data_dir().join("cache").join("audio")
}

static STATE: LazyLock<Mutex<State>> = LazyLock::new(|| {
    let read = |name: &str| std::fs::read_to_string(dir().join(name)).ok();
    Mutex::new(State {
        index: read("index.json").and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default(),
        settings: read("settings.json").and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default(),
    })
});

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn save(state: &State) {
    let _ = std::fs::create_dir_all(dir());
    let _ = std::fs::write(dir().join("index.json"), serde_json::to_vec(&state.index).unwrap_or_default());
}

fn file_name(id: &str, mime: &str) -> String {
    let safe: String = id.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect();
    let ext = if mime.contains("mp4") {
        "m4a"
    } else if mime.contains("mpeg") {
        "mp3"
    } else if mime.contains("ogg") {
        "ogg"
    } else {
        "webm"
    };
    format!("{safe}.{ext}")
}

pub struct Cached {
    pub path: PathBuf,
    pub mime: String,
}

pub fn get(id: &str) -> Option<Cached> {
    let mut s = STATE.lock();
    let entry = s.index.get_mut(id)?;
    let path = dir().join(&entry.file);
    if !path.metadata().is_ok_and(|m| m.is_file() && m.len() == entry.size && m.len() > 0) {
        s.index.remove(id);
        save(&s);
        return None;
    }
    entry.used = now();
    let found = Cached { path, mime: entry.mime.clone() };
    save(&s);
    Some(found)
}

pub fn has(id: &str) -> bool {
    STATE.lock().index.contains_key(id)
}

fn total(s: &State, pinned: bool) -> u64 {
    s.index.values().filter(|e| e.pinned == pinned).map(|e| e.size).sum()
}

pub fn audio_header(bytes: &[u8]) -> bool {
    bytes.starts_with(b"ID3")
        || matches!(bytes, [0xff, b, ..] if b & 0xe0 == 0xe0)
        || bytes.starts_with(b"OggS")
        || bytes.starts_with(b"fLaC")
        || bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3])
        || matches!(bytes.get(4..8), Some(b"ftyp" | b"styp" | b"moov" | b"moof"))
}

pub fn put(id: &str, bytes: &[u8], mime: &str, pinned: bool) -> Result<()> {
    if bytes.len() < 10_000 || !audio_header(bytes) {
        return Ok(());
    }
    let mut s = STATE.lock();
    if pinned && s.settings.max_downloads > 0 && total(&s, true) + bytes.len() as u64 > s.settings.max_downloads {
        return Ok(());
    }
    std::fs::create_dir_all(dir())?;
    let file = file_name(id, mime);
    std::fs::write(dir().join(&file), bytes)?;
    let was_pinned = s.index.get(id).is_some_and(|e| e.pinned);
    s.index.insert(id.to_owned(), Entry { file, size: bytes.len() as u64, mime: mime.to_owned(), used: now(), pinned: pinned || was_pinned });
    evict(&mut s);
    save(&s);
    Ok(())
}

fn evict(s: &mut State) {
    if s.settings.max_cache == 0 {
        return;
    }
    let mut cached: Vec<(String, u64, u64, String)> =
        s.index.iter().filter(|(_, e)| !e.pinned).map(|(id, e)| (id.clone(), e.used, e.size, e.file.clone())).collect();
    cached.sort_by_key(|c| c.1);
    let mut size: u64 = cached.iter().map(|c| c.2).sum();
    for (id, _, bytes, file) in cached {
        if size <= s.settings.max_cache {
            break;
        }
        let _ = std::fs::remove_file(dir().join(file));
        s.index.remove(&id);
        size -= bytes;
    }
}

pub fn remove(id: &str) -> bool {
    let mut s = STATE.lock();
    let Some(entry) = s.index.remove(id) else { return false };
    let _ = std::fs::remove_file(dir().join(entry.file));
    save(&s);
    true
}

pub fn cached(ids: &[String]) -> Vec<String> {
    let s = STATE.lock();
    ids.iter().filter(|id| s.index.contains_key(*id)).cloned().collect()
}

pub fn set_pinned(ids: &[String]) -> Vec<String> {
    let mut s = STATE.lock();
    let want: std::collections::HashSet<&String> = ids.iter().collect();
    for (id, e) in s.index.iter_mut() {
        e.pinned = want.contains(id);
    }
    evict(&mut s);
    save(&s);
    want.into_iter().filter(|id| !s.index.contains_key(*id)).cloned().collect()
}

pub fn set_settings(patch: SettingsPatch) -> Result<()> {
    let mut s = STATE.lock();
    if let Some(v) = patch.max_cache {
        s.settings.max_cache = v;
    }
    if let Some(v) = patch.max_downloads {
        s.settings.max_downloads = v;
    }
    if let Some(v) = patch.download_liked {
        s.settings.download_liked = v;
    }
    std::fs::create_dir_all(dir())?;
    std::fs::write(dir().join("settings.json"), serde_json::to_vec(&s.settings)?)?;
    evict(&mut s);
    save(&s);
    Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    cache: u64,
    cache_songs: usize,
    downloads: u64,
    download_songs: usize,
    free: u64,
    disk: u64,
    settings: Settings,
}

pub fn stats() -> Stats {
    let s = STATE.lock();
    let (free, disk) = disk_space();
    Stats {
        cache: total(&s, false),
        cache_songs: s.index.values().filter(|e| !e.pinned).count(),
        downloads: total(&s, true),
        download_songs: s.index.values().filter(|e| e.pinned).count(),
        free,
        disk,
        settings: s.settings,
    }
}

#[cfg(windows)]
fn disk_space() -> (u64, u64) {
    use windows::core::HSTRING;
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let (mut free, mut total) = (0u64, 0u64);
    let path = HSTRING::from(paths::data_dir().as_os_str());
    unsafe {
        let _ = GetDiskFreeSpaceExW(&path, Some(&mut free), Some(&mut total), None);
    }
    (free, total)
}

#[cfg(unix)]
fn disk_space() -> (u64, u64) {
    use std::os::unix::ffi::OsStrExt;
    let Ok(path) = std::ffi::CString::new(paths::data_dir().as_os_str().as_bytes()) else { return (0, 0) };
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(path.as_ptr(), &mut s) } != 0 {
        return (0, 0);
    }
    let block = s.f_frsize as u64;
    (s.f_bavail as u64 * block, s.f_blocks as u64 * block)
}

pub fn clear(downloads_too: bool) {
    let mut s = STATE.lock();
    let gone: Vec<(String, String)> = s.index.iter().filter(|(_, e)| downloads_too || !e.pinned).map(|(id, e)| (id.clone(), e.file.clone())).collect();
    for (id, file) in gone {
        let _ = std::fs::remove_file(dir().join(file));
        s.index.remove(&id);
    }
    save(&s);
}

pub fn folder() -> PathBuf {
    let d = dir();
    let _ = std::fs::create_dir_all(&d);
    d
}
