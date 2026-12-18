use crate::error::{Error, Result};
use crate::paths;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::MimeType;
use lofty::tag::{Accessor, ItemKey};
use parking_lot::Mutex;
use serde::Serialize;
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use tauri::{AppHandle, Emitter};

pub const MEDIA_EXT: [&str; 10] = ["mp3", "flac", "m4a", "aac", "ogg", "opus", "wav", "webm", "mp4", "m4v"];

pub fn cover_dir() -> PathBuf {
    paths::data_dir().join("library").join("covers")
}
pub fn image_dir() -> PathBuf {
    paths::data_dir().join("library").join("images")
}
fn index_file() -> PathBuf {
    paths::data_dir().join("library").join("index.json")
}

static ALLOWED: LazyLock<Mutex<HashMap<String, String>>> =
    LazyLock::new(|| Mutex::new(std::fs::read_to_string(index_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()));

fn save() -> Result<()> {
    std::fs::create_dir_all(index_file().parent().unwrap())?;
    std::fs::write(index_file(), serde_json::to_vec(&*ALLOWED.lock())?)?;
    Ok(())
}

fn short_hash(s: &[u8], len: usize) -> String {
    hex::encode(Sha1::digest(s))[..len].to_owned()
}

pub fn file_of(id: &str) -> Option<PathBuf> {
    ALLOWED.lock().get(id).map(PathBuf::from)
}

pub fn folder_cover_of(id: &str) -> Option<PathBuf> {
    ALLOWED.lock().get(&format!("cover:{id}")).map(PathBuf::from)
}

pub fn is_cover_name(n: &str) -> bool {
    let (stem, ext) = n.split_once('.').unwrap_or((n, ""));
    stem.len() == 16 && stem.bytes().all(|b| b.is_ascii_hexdigit()) && matches!(ext, "jpg" | "png")
}

pub fn is_image_name(n: &str) -> bool {
    let (stem, ext) = n.split_once('.').unwrap_or((n, ""));
    stem.len() == 24 && stem.bytes().all(|b| b.is_ascii_hexdigit()) && matches!(ext, "jpg" | "png" | "webp" | "gif")
}

pub fn mime_of(p: &Path) -> &'static str {
    match p.extension().and_then(|e| e.to_str()).map(str::to_lowercase).as_deref() {
        Some("mp3") => "audio/mpeg",
        Some("flac") => "audio/flac",
        Some("m4a") => "audio/mp4",
        Some("aac") => "audio/aac",
        Some("ogg" | "opus") => "audio/ogg",
        Some("wav") => "audio/wav",
        Some("mp4" | "m4v") => "video/mp4",
        Some("webm") => "video/webm",
        _ => "application/octet-stream",
    }
}

fn is_media(p: &Path) -> bool {
    p.extension().and_then(|e| e.to_str()).is_some_and(|e| MEDIA_EXT.contains(&e.to_lowercase().as_str()))
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            walk(&p, out);
        } else if is_media(&p) {
            out.push(p);
        }
    }
}

fn folder_cover(dir: &Path) -> Option<PathBuf> {
    ["cover.jpg", "cover.png", "folder.jpg", "folder.png", "front.jpg", "album.jpg"].iter().map(|n| dir.join(n)).find(|p| p.exists())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    id: String,
    title: String,
    artist: String,
    album: String,
    album_artist: String,
    duration: f64,
    track_no: Option<u32>,
    year: Option<u32>,
    genre: Option<String>,
    cover: Option<String>,
    src: String,
    path: String,
    added_at: u64,
}

fn read_one(file: &Path) -> Option<Imported> {
    let tagged = lofty::read_from_path(file).ok();
    if tagged.is_none() && !mime_of(file).starts_with("video/") {
        return None;
    }
    let tag = tagged.as_ref().and_then(|t| t.primary_tag().or_else(|| t.first_tag()));
    let get = |f: &dyn Fn(&lofty::tag::Tag) -> Option<String>| tag.and_then(f).filter(|s| !s.trim().is_empty());
    let dir = file.parent().unwrap_or(Path::new("."));
    let album = get(&|t| t.album().map(|s| s.into_owned())).unwrap_or_else(|| dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default());
    let artist = get(&|t| t.artist().map(|s| s.into_owned()));
    let album_artist = get(&|t| t.get_string(&ItemKey::AlbumArtist).map(str::to_owned)).or_else(|| artist.clone()).unwrap_or_else(|| "Unknown artist".into());
    let year = get(&|t| t.get_string(&ItemKey::Year).or_else(|| t.get_string(&ItemKey::RecordingDate)).map(str::to_owned))
        .and_then(|y| y.get(..4).and_then(|y| y.parse().ok()));
    let cover_id = short_hash(format!("{album_artist}::{album}").as_bytes(), 16);
    let mut cover = None;
    if let Some(pic) = tag.and_then(|t| t.pictures().first()) {
        let ext = if pic.mime_type() == Some(&MimeType::Png) { "png" } else { "jpg" };
        let target = cover_dir().join(format!("{cover_id}.{ext}"));
        if !target.exists() {
            let _ = std::fs::write(&target, pic.data());
        }
        cover = Some(format!("glint-media://cover/{cover_id}.{ext}"));
    } else if let Some(fc) = folder_cover(dir) {
        ALLOWED.lock().insert(format!("cover:{cover_id}"), fc.to_string_lossy().into_owned());
        cover = Some(format!("glint-media://folder-cover/{cover_id}"));
    }
    let path = file.to_string_lossy().into_owned();
    let id = short_hash(path.as_bytes(), 16);
    ALLOWED.lock().insert(id.clone(), path.clone());
    Some(Imported {
        title: get(&|t| t.title().map(|s| s.into_owned())).unwrap_or_else(|| file.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()),
        artist: artist.unwrap_or_else(|| album_artist.clone()),
        duration: tagged.as_ref().map_or(0.0, |t| t.properties().duration().as_secs_f64()),
        track_no: tag.and_then(|t| t.track()),
        genre: get(&|t| t.genre().map(|s| s.into_owned())),
        src: format!("glint-media://track/{id}"),
        added_at: chrono::Utc::now().timestamp_millis() as u64,
        id,
        album,
        album_artist,
        year,
        cover,
        path,
    })
}

#[derive(Clone, Serialize)]
struct Progress {
    done: usize,
    total: usize,
}

pub fn import(app: &AppHandle, paths: &[PathBuf]) -> Result<Vec<Imported>> {
    let mut files = Vec::new();
    for p in paths {
        if p.is_dir() {
            walk(p, &mut files);
        } else if is_media(p) {
            files.push(p.clone());
        }
    }
    std::fs::create_dir_all(cover_dir())?;
    let total = files.len();
    let _ = app.emit("library:progress", Progress { done: 0, total });
    let mut out = Vec::new();
    for (i, f) in files.iter().enumerate() {
        if let Some(t) = read_one(f) {
            out.push(t);
        }
        if i % 5 == 0 || i + 1 == total {
            let _ = app.emit("library:progress", Progress { done: i + 1, total });
        }
    }
    save()?;
    Ok(out)
}

pub fn remove(ids: &[String]) -> Result<()> {
    {
        let mut allowed = ALLOWED.lock();
        for id in ids {
            allowed.remove(id);
        }
    }
    save()
}

pub fn local_lyrics(id: &str) -> Option<String> {
    let file = file_of(id)?;
    std::fs::read_to_string(file.with_extension("lrc")).ok()
}

pub fn save_image(data_url: &str) -> Result<String> {
    use base64::Engine;
    let rest = data_url.strip_prefix("data:image/").ok_or_else(|| Error::msg("not an image"))?;
    let (kind, b64) = rest.split_once(";base64,").ok_or_else(|| Error::msg("not an image"))?;
    let ext = match kind {
        "jpeg" => "jpg",
        "png" | "webp" | "gif" => kind,
        _ => return Err(Error::msg("not an image")),
    };
    if data_url.len() > 15_000_000 {
        return Err(Error::msg("picture too large"));
    }
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|_| Error::msg("not an image"))?;
    let name = format!("{}.{ext}", &hex::encode(sha2::Sha256::digest(&bytes))[..24]);
    std::fs::create_dir_all(image_dir())?;
    std::fs::write(image_dir().join(&name), bytes)?;
    Ok(format!("glint-media://image/{name}"))
}
