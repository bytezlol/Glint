use crate::cache;
use crate::error::{Error, Result};
use crate::http::client;
use crate::sources::{soundcloud, ytmusic};
use crate::youtube;
pub use backup::Metadata;
use parking_lot::Mutex;
use regex::Regex;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};
use ytmusic::client::{request, Profile};

mod backup;

#[derive(Clone)]
pub enum Resolved {
    Url { url: String, mime: String, user_agent: Option<&'static str>, expires: Instant, cacheable: bool },
    Bytes { bytes: Arc<Vec<u8>>, mime: String },
}

static SAVER: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn set_saver(on: bool) {
    SAVER.store(on, std::sync::atomic::Ordering::Relaxed);
}

pub fn saver() -> bool {
    SAVER.load(std::sync::atomic::Ordering::Relaxed)
}

const PROFILES: [Profile; 2] = [
    Profile {
        name: "ANDROID_VR",
        version: "1.65.10",
        id: "28",
        origin: "https://www.youtube.com",
        user_agent: Some("com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip"),
        ua_in_context: true,
        extra: &[("osName", "Android"), ("osVersion", "12L"), ("deviceMake", "Oculus"), ("deviceModel", "Quest 3"), ("androidSdkVersion", "32")],
    },
    Profile {
        name: "VISIONOS",
        version: "1.02",
        id: "101",
        origin: "https://www.youtube.com",
        user_agent: Some("Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"),
        ua_in_context: true,
        extra: &[("osName", "visionOS"), ("osVersion", "26.5.23O471"), ("deviceMake", "Apple"), ("deviceModel", "RealityDevice17,1")],
    },
];

static PREFERRED: AtomicUsize = AtomicUsize::new(1);

static EXPIRE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[?&]expire=(\d+)").unwrap());

async fn probe(url: &str, user_agent: Option<&str>) -> Result<Option<String>> {
    let mut request = client().get(url).header("range", "bytes=0-63").timeout(Duration::from_secs(5));
    if let Some(ua) = user_agent {
        request = request.header("user-agent", ua);
    }
    let mut response = request.send().await?;
    if !response.status().is_success() {
        return Err(Error::msg(format!("Stream refused (HTTP {})", response.status().as_u16())));
    }
    let mut head = Vec::new();
    while head.len() < 8 {
        let Some(chunk) = response.chunk().await? else { break };
        head.extend_from_slice(&chunk[..chunk.len().min(8 - head.len())]);
    }
    if !cache::audio_header(&head) {
        return Err(Error::msg("Expected audio"));
    }
    Ok(response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').next())
        .filter(|v| v.starts_with("audio/"))
        .map(str::to_owned))
}

async fn youtube(video_id: &str) -> Result<Resolved> {
    let first = PREFERRED.load(Ordering::Relaxed);
    let mut errors = Vec::new();
    for i in [first, 1 - first] {
        let profile = &PROFILES[i];
        let attempt: Result<Resolved> = async {
            let body = request("player", json!({ "videoId": video_id, "contentCheckOk": true, "racyCheckOk": true }), profile).await?;
            let status = body["playabilityStatus"]["status"].as_str().unwrap_or("OK");
            if status != "OK" {
                return Err(Error::msg(body["playabilityStatus"]["reason"].as_str().unwrap_or(status).to_owned()));
            }
            let audio: Vec<&Value> = crate::json::arr(&body["streamingData"]["adaptiveFormats"])
                .iter()
                .filter(|f| f["mimeType"].as_str().is_some_and(|m| m.starts_with("audio/")) && f["url"].is_string())
                .collect();

            let saver = saver();
            let order: &[u64] = match (cfg!(target_os = "ios"), saver) {
                (true, true) => &[139, 140],
                (true, false) => &[140, 139],
                (false, true) => &[250, 249, 139, 251, 140],
                (false, false) => &[251, 140, 250, 249, 139],
            };
            let pick = order
                .iter()
                .find_map(|itag| audio.iter().find(|f| f["itag"] == *itag))
                .or_else(|| {
                    audio
                        .iter()
                        .filter(|f| !cfg!(target_os = "ios") || f["mimeType"].as_str().is_some_and(|m| m.starts_with("audio/mp4")))
                        .max_by_key(|f| f["bitrate"].as_u64().unwrap_or(0))
                })
                .ok_or_else(|| Error::msg("no direct audio formats"))?;
            let url = pick["url"].as_str().unwrap_or_default().to_owned();

            probe(&url, profile.user_agent).await?;
            PREFERRED.store(i, Ordering::Relaxed);
            let now = chrono::Utc::now().timestamp() as u64;
            let expires_at = EXPIRE.captures(&url).and_then(|c| c[1].parse::<u64>().ok()).filter(|e| *e > now + 60);
            let ttl = expires_at.map(|e| Duration::from_secs(e - now - 60)).unwrap_or(Duration::from_secs(3 * 3600));
            let mime = pick["mimeType"].as_str().unwrap_or("audio/webm").split(';').next().unwrap_or("audio/webm").to_owned();
            Ok(Resolved::Url { url, mime, user_agent: profile.user_agent, expires: Instant::now() + ttl, cacheable: true })
        }
        .await;
        match attempt {
            Ok(r) => return Ok(r),
            Err(e) => errors.push(format!("{}: {e}", profile.name)),
        }
    }
    Err(Error::msg(format!("YouTube playback failed ({})", errors.join("; "))))
}

async fn soundcloud_only(id: &str) -> Result<Resolved> {
    Ok(match soundcloud::stream::resolve(id).await? {
        soundcloud::stream::Stream::Url { url, mime, expires_in_secs } => {
            probe(&url, None).await?;
            Resolved::Url { url, mime, user_agent: None, expires: Instant::now() + Duration::from_secs(expires_in_secs.saturating_sub(30)), cacheable: true }
        }
        soundcloud::stream::Stream::Bytes { bytes, mime } if cache::audio_header(&bytes) => Resolved::Bytes { bytes: Arc::new(bytes), mime },
        _ => return Err(Error::msg("Expected SoundCloud audio")),
    })
}

async fn resolve_uncached(id: &str, metadata: Option<&Metadata>, backup_only: bool) -> Result<Resolved> {
    if backup_only {
        return backup::find(id, metadata).await;
    }
    let primary = async {
        match id.strip_prefix("yt:") {
            Some(video) => youtube(video).await,
            None => soundcloud_only(id).await,
        }
    };
    first_playable(primary, backup::find(id, metadata), Duration::from_secs(3)).await
}

async fn first_playable<T>(
    primary: impl std::future::Future<Output = Result<T>>,
    backup: impl std::future::Future<Output = Result<T>>,
    delay: Duration,
) -> Result<T> {
    let primary = async { tokio::time::timeout(Duration::from_secs(12), primary).await.unwrap_or_else(|_| Err(Error::msg("Playback request timed out"))) };
    tokio::pin!(primary);
    tokio::pin!(backup);
    let outcome = match tokio::time::timeout(delay, &mut primary).await {
        Ok(result) => result,
        Err(_) => tokio::select! {
            result = &mut primary => result,
            result = &mut backup => return match result {
                Ok(stream) => Ok(stream),
                Err(_) => primary.await,
            },
        },
    };
    match outcome {
        Ok(stream) => Ok(stream),
        Err(error) => backup.await.map_err(|_| error),
    }
}

static RESOLVED: LazyLock<Mutex<HashMap<String, Resolved>>> = LazyLock::new(Default::default);
static LOCKS: LazyLock<Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>> = LazyLock::new(Default::default);
static FAILURES: LazyLock<Mutex<HashMap<String, String>>> = LazyLock::new(Default::default);

static PLAYABLE_ID: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^(yt:[\w-]{11}|sc:\d+)$").unwrap());

pub fn is_playable_id(id: &str) -> bool {
    PLAYABLE_ID.is_match(id)
}

fn fresh(r: &Resolved) -> bool {
    match r {
        Resolved::Url { expires, .. } => *expires > Instant::now(),
        Resolved::Bytes { .. } => true,
    }
}

pub async fn resolve(id: &str, refresh: bool) -> Result<Resolved> {
    resolve_stream(id, None, refresh, false).await
}

pub async fn resolve_stream(id: &str, metadata: Option<&Metadata>, refresh: bool, backup_only: bool) -> Result<Resolved> {
    if !refresh {
        if let Some(r) = RESOLVED.lock().get(id).filter(|r| fresh(r)) {
            return Ok(r.clone());
        }
    }
    let lock = LOCKS.lock().entry(id.to_owned()).or_default().clone();
    let _guard = lock.lock().await;
    let cached = RESOLVED.lock().get(id).filter(|r| !refresh && fresh(r)).cloned();
    let result = match cached {
        Some(stream) => Ok(stream),
        None => resolve_uncached(id, metadata, backup_only).await,
    };
    match &result {
        Ok(r) => {
            FAILURES.lock().remove(id);
            let mut all = RESOLVED.lock();
            if all.len() >= 300 {
                all.retain(|_, v| matches!(v, Resolved::Bytes { .. }));
            }
            all.insert(id.to_owned(), r.clone());

            let buffered: Vec<String> = all.iter().filter(|(_, v)| matches!(v, Resolved::Bytes { .. })).map(|(k, _)| k.clone()).collect();
            if buffered.len() > 6 {
                if let Some(old) = buffered.iter().find(|k| k.as_str() != id) {
                    all.remove(old);
                }
            }
        }
        Err(e) => {
            let mut failures = FAILURES.lock();
            if failures.len() >= 300 {
                failures.clear();
            }
            failures.insert(id.to_owned(), friendly(&e.to_string()));
        }
    }
    let mut locks = LOCKS.lock();
    if Arc::strong_count(&lock) == 2 {
        locks.remove(id);
    }
    result
}

pub fn forget(id: &str) {
    RESOLVED.lock().remove(id);
}

pub fn warm(id: &str) {
    prepare(id, None, false);
}

pub fn prepare(id: &str, metadata: Option<Metadata>, download: bool) {
    if is_playable_id(id) && !cache::has(id) {
        let id = id.to_owned();
        crate::host::spawn(async move {
            if download {
                fill(&id, false, metadata.as_ref()).await;
            } else {
                let _ = resolve_stream(&id, metadata.as_ref(), false, false).await;
            }
        });
    }
}

static FILLING: LazyLock<Mutex<std::collections::HashSet<String>>> = LazyLock::new(Default::default);

async fn fill(id: &str, pinned: bool, metadata: Option<&Metadata>) {
    if !is_playable_id(id) || (cache::has(id) && !pinned) || !FILLING.lock().insert(id.to_owned()) {
        return;
    }
    let outcome: Result<()> = async {
        match resolve_stream(id, metadata, false, false).await? {
            Resolved::Bytes { bytes, mime } => cache::put(id, &bytes, &mime, pinned),
            Resolved::Url { cacheable: false, .. } => Ok(()),
            Resolved::Url { url, mime, user_agent, .. } => {
                let mut req = client().get(&url).header("range", "bytes=0-").timeout(Duration::from_secs(120));
                if let Some(ua) = user_agent {
                    req = req.header("user-agent", ua);
                }
                let res = req.send().await?.error_for_status()?;
                let headers = res.headers();
                if headers.get("content-type").and_then(|v| v.to_str().ok()).is_some_and(|v| v.starts_with("text/") || v.contains("json")) {
                    return Err(Error::msg("Expected audio"));
                }
                let size = headers
                    .get("content-range")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.rsplit_once('/'))
                    .and_then(|(_, total)| total.parse::<usize>().ok());
                let bytes = res.bytes().await?;
                if size.is_some_and(|total| total != bytes.len()) {
                    return Err(Error::msg("Incomplete audio"));
                }
                cache::put(id, &bytes, &mime, pinned)
            }
        }
    }
    .await;
    if let Err(e) = outcome {
        log::warn!("caching {id}: {e}");
    }
    FILLING.lock().remove(id);
}

pub fn prefetch(id: &str) {
    prepare(id, None, true);
}

static DOWNLOADING: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(Default::default);

static WANTED: LazyLock<Mutex<Vec<String>>> = LazyLock::new(Default::default);

pub fn download_offline(ids: Vec<String>) {
    *WANTED.lock() = ids;
    crate::host::spawn(async move {
        let Ok(_guard) = DOWNLOADING.try_lock() else { return };
        let mut tried = std::collections::HashSet::new();
        loop {
            let wanted = WANTED.lock().clone();
            let Some(id) = cache::set_pinned(&wanted).into_iter().find(|id| !tried.contains(id)) else { break };
            tried.insert(id.clone());
            fill(&id, true, None).await;
        }
    });
}

pub fn why(id: &str) -> Option<String> {
    FAILURES.lock().get(id).cloned()
}

fn friendly(m: &str) -> String {
    let l = m.to_lowercase();
    let signed_in = youtube::auth::is_signed_in();
    if l.contains("confirm your age") {
        if signed_in {
            "It's age-restricted and your YouTube account couldn't play it."
        } else {
            "It's age-restricted. Sign in with YouTube to play it."
        }
    } else if l.contains("sign in") || l.contains("bot") {
        if signed_in {
            "YouTube could not play this song with your account."
        } else {
            "YouTube wants you to sign in to play this one."
        }
    } else if l.contains("not available in your country") || l.contains("region") {
        "It isn't available in your country."
    } else if ["dns", "error sending request", "connection", "timed out", "network"].iter().any(|w| l.contains(w)) {
        "Glint couldn't reach YouTube or SoundCloud. Check your internet connection."
    } else if l.contains("403") || l.contains("forbidden") || l.contains("refused") {
        "The stream was refused and no matching backup was available."
    } else if l.contains("preview_only") {
        "SoundCloud only has a 30 second preview of it."
    } else if l.contains("blocked") {
        "SoundCloud blocks it in your country."
    } else if ["unavailable", "removed", "private", "not found", "not_found"].iter().any(|w| l.contains(w)) {
        "It was removed or made private."
    } else {
        "No playable recording was found on YouTube Music, SoundCloud or Audius."
    }
    .to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::future::{pending, ready};

    #[tokio::test]
    async fn fast_primary_never_queries_backups() {
        let result = first_playable(ready(Ok(1)), async { panic!("backup was polled") }, Duration::from_secs(3)).await;
        assert_eq!(result.unwrap(), 1);
    }

    #[tokio::test]
    async fn backup_works_after_a_failure_or_stall() {
        let error = ready(Err(Error::msg("unavailable")));
        assert_eq!(first_playable(error, ready(Ok(2)), Duration::from_secs(3)).await.unwrap(), 2);
        assert_eq!(first_playable(pending(), ready(Ok(2)), Duration::ZERO).await.unwrap(), 2);
        let slow = async {
            tokio::time::sleep(Duration::from_millis(10)).await;
            Ok(1)
        };
        assert_eq!(first_playable(slow, ready(Err(Error::msg("no match"))), Duration::ZERO).await.unwrap(), 1);
        let both = first_playable(ready(Err::<(), _>(Error::msg("sign in"))), ready(Err(Error::msg("no match"))), Duration::ZERO).await;
        assert_eq!(both.unwrap_err().to_string(), "sign in");
    }

    #[test]
    fn reject_empty_streams_and_error_pages_before_playback() {
        for invalid in [&[][..], b"<html>not music", b"{\"error\":true}", b"#EXTM3U"] {
            assert!(!cache::audio_header(invalid));
        }
        for valid in [&b"ID3"[..], b"\0\0\0 ftyp", b"OggS", &[0x1a, 0x45, 0xdf, 0xa3], &[0xff, 0xfb]] {
            assert!(cache::audio_header(valid));
        }
    }
}
