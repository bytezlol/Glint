mod artwork;

use crate::playback::{self, Resolved};
use crate::{cache, http::client, library};
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::time::Duration;

const CHUNK: u64 = 4 * 1024 * 1024;

pub struct Media {
    pub status: u16,
    pub mime: String,
    pub headers: Vec<(&'static str, String)>,
    pub body: Vec<u8>,
}

impl Media {
    fn error(status: u16, text: &str) -> Self {
        Self { status, mime: "text/plain".into(), headers: vec![], body: text.as_bytes().to_vec() }
    }
}

fn parse_range(range: Option<&str>, size: u64) -> Option<(u64, u64)> {
    let spec = range?.trim().strip_prefix("bytes=")?;
    let (a, b) = spec.split_once('-')?;
    if size == 0 {
        return None;
    }
    let start: u64 = if a.is_empty() { size.saturating_sub(b.parse().ok()?) } else { a.parse().ok()? };
    let end = if b.is_empty() || a.is_empty() { start.saturating_add(CHUNK - 1).min(size - 1) } else { b.parse::<u64>().ok()?.min(size - 1) };
    (start <= end).then_some((start, end))
}

fn sliced(bytes: &[u8], mime: &str, range: Option<&str>) -> Media {
    let size = bytes.len() as u64;
    match parse_range(range, size) {
        Some((start, end)) => Media {
            status: 206,
            mime: mime.into(),
            headers: vec![("content-range", format!("bytes {start}-{end}/{size}"))],
            body: bytes[start as usize..=end as usize].to_vec(),
        },
        None => Media { status: 200, mime: mime.into(), headers: vec![], body: bytes.to_vec() },
    }
}

fn file(path: &Path, mime: &str, range: Option<&str>) -> Media {
    let Ok(mut f) = std::fs::File::open(path) else { return Media::error(404, "Not found") };
    let size = f.metadata().map(|m| m.len()).unwrap_or(0);
    let video = mime.starts_with("video/");
    let range = if video { range.or(Some("bytes=0-")) } else { range };
    match parse_range(range, size) {
        Some((start, end)) => {
            let end = if video { end.min(start.saturating_add(CHUNK - 1)) } else { end };
            let mut body = vec![0; (end - start + 1) as usize];
            if f.seek(SeekFrom::Start(start)).and_then(|_| f.read_exact(&mut body)).is_err() {
                return Media::error(500, "read error");
            }
            Media { status: 206, mime: mime.into(), headers: vec![("content-range", format!("bytes {start}-{end}/{size}"))], body }
        }
        None if video => Media { status: 416, mime: mime.into(), headers: vec![("content-range", format!("bytes */{size}"))], body: vec![] },
        None => match std::fs::read(path) {
            Ok(body) => Media { status: 200, mime: mime.into(), headers: vec![], body },
            Err(_) => Media::error(404, "Not found"),
        },
    }
}

async fn stream(id: &str, range: Option<&str>, query: Option<&str>) -> Media {
    if !playback::is_playable_id(id) {
        return Media::error(404, "Not found");
    }
    let metadata = query.and_then(playback::Metadata::from_query);
    let flag = |name| query.is_some_and(|q| q.split('&').any(|kv| kv == name));
    let recovery = flag("recovery=1");
    let restart = recovery || flag("restart=1");
    let beginning = range.is_none_or(|r| r.starts_with("bytes=0-"));
    if let Some(c) = (!restart).then(|| cache::get(id)).flatten() {
        let cached = file(&c.path, &c.mime, range);
        if cached.status < 400 && !cached.body.is_empty() && (!beginning || cached.body.len() < 8 || cache::audio_header(&cached.body)) {
            return cached;
        }
    }

    let cache_audio = beginning && (cfg!(desktop) || !playback::saver());
    for attempt in 0..2 {
        let refresh = attempt > 0 || restart && beginning;
        let backup = beginning && if recovery { attempt == 0 } else { attempt > 0 };
        let resolved = match playback::resolve_stream(id, metadata.as_ref(), refresh, backup).await {
            Ok(r) => r,
            Err(_) if recovery && attempt == 0 => continue,
            Err(e) => {
                log::warn!("stream {id}: {e}");
                return Media::error(502, "Unavailable");
            }
        };
        match resolved {
            Resolved::Bytes { bytes, mime } => {
                if cache_audio {
                    playback::prefetch(id);
                }
                return sliced(&bytes, &mime, range);
            }
            Resolved::Url { url, mime, user_agent, cacheable, .. } => {
                let wanted = match range.and_then(|r| r.strip_prefix("bytes=")).and_then(|r| r.split_once('-')) {
                    Some((a, "")) if !a.is_empty() => format!("bytes={a}-{}", a.parse::<u64>().unwrap_or(0).saturating_add(CHUNK - 1)),
                    Some((a, b)) => format!("bytes={a}-{b}"),
                    None => "bytes=0-".into(),
                };
                let mut req = client().get(&url).header("range", &wanted).timeout(Duration::from_secs(20));
                if let Some(ua) = user_agent {
                    req = req.header("user-agent", ua);
                }
                let res = match req.send().await {
                    Ok(r) if r.status().is_success() => r,
                    _ => {
                        playback::forget(id);
                        continue;
                    }
                };
                let status = res.status().as_u16();
                let content_range = res.headers().get("content-range").and_then(|v| v.to_str().ok()).map(str::to_owned);
                let invalid = res.headers().get("content-type").and_then(|v| v.to_str().ok()).is_some_and(|v| v.starts_with("text/") || v.contains("json"));
                let body = res.bytes().await.unwrap_or_default();
                if invalid || body.is_empty() || beginning && body.len() >= 8 && !cache::audio_header(&body) {
                    playback::forget(id);
                    continue;
                }

                if cache_audio && cacheable {
                    let total = content_range.as_deref().and_then(|v| v.rsplit_once('/')).and_then(|(_, n)| n.parse::<usize>().ok());
                    if status == 200 || total == Some(body.len()) {
                        let (key, data, kind) = (id.to_owned(), body.clone(), mime.clone());
                        tokio::task::spawn_blocking(move || {
                            if !cache::has(&key) {
                                let _ = cache::put(&key, &data, &kind, false);
                            }
                        });
                    } else {
                        playback::prefetch(id);
                    }
                }
                let body = body.to_vec();
                if range.is_none() {
                    return Media { status: 200, mime, headers: vec![], body };
                }
                let headers = content_range.map(|c| vec![("content-range", c)]).unwrap_or_default();
                return Media { status, mime, headers, body };
            }
        }
    }
    Media::error(502, "Unavailable")
}

fn image_mime(name: &str) -> &'static str {
    match name.rsplit('.').next().map(str::to_lowercase).as_deref() {
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        _ => "image/jpeg",
    }
}

pub async fn handle(path: &str, range: Option<&str>) -> Media {
    let path = path.trim_start_matches('/');
    let (kind, raw) = path.split_once('/').unwrap_or((path, ""));
    let name = percent_encoding::percent_decode_str(raw).decode_utf8_lossy().into_owned();
    match kind {
        "artwork" => artwork::serve(&name).await,
        "stream" => stream(&name, range, None).await,
        "track" => match library::file_of(&name) {
            Some(p) => file(&p, library::mime_of(&p), range),
            None => Media::error(404, "Not found"),
        },
        "folder-cover" => match library::folder_cover_of(&name) {
            Some(p) => file(&p, image_mime(&p.to_string_lossy()), None),
            None => Media::error(404, "Not found"),
        },
        "cover" if library::is_cover_name(&name) => file(&library::cover_dir().join(&name), image_mime(&name), None),
        "image" if library::is_image_name(&name) => file(&library::image_dir().join(&name), image_mime(&name), None),
        _ => Media::error(404, "Not found"),
    }
}

pub fn protocol(request: tauri::http::Request<Vec<u8>>, responder: tauri::UriSchemeResponder) {
    let path = request.uri().path().to_owned();
    let query = request.uri().query().map(str::to_owned);
    let range = request.headers().get("range").and_then(|v| v.to_str().ok()).map(str::to_owned);
    tauri::async_runtime::spawn(async move {
        let media = if let Some(raw) = path.trim_start_matches('/').strip_prefix("stream/") {
            let id = percent_encoding::percent_decode_str(raw).decode_utf8_lossy();
            stream(&id, range.as_deref(), query.as_deref()).await
        } else {
            handle(&path, range.as_deref()).await
        };
        let mut res = tauri::http::Response::builder()
            .status(media.status)
            .header("content-type", &media.mime)
            .header("accept-ranges", "bytes")
            .header("access-control-allow-origin", "*")
            .header("content-length", media.body.len().to_string());
        for (k, v) in &media.headers {
            res = res.header(*k, v);
        }
        responder.respond(res.body(media.body).unwrap_or_default());
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_video_reads_are_bounded_and_seekable() {
        let path = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::File::create(&path).unwrap().set_len(CHUNK + 128).unwrap();
        let head = file(&path, "video/mp4", None);
        assert_eq!(head.status, 206);
        assert_eq!(head.body.len() as u64, CHUNK);
        assert_eq!(file(&path, "video/mp4", Some("bytes=0-99999999")).body.len() as u64, CHUNK);
        let tail = file(&path, "video/mp4", Some(&format!("bytes={CHUNK}-")));
        assert_eq!(tail.body.len(), 128);
        assert_eq!(file(&path, "video/mp4", Some("bytes=99999999-")).status, 416);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn seeking_in_buffered_audio_preserves_ranges() {
        let media = sliced(b"0123456789", "audio/mpeg", Some("bytes=3-5"));
        assert_eq!(media.status, 206);
        assert_eq!(media.body, b"345");
        assert_eq!(media.headers[0].1, "bytes 3-5/10");
    }

    #[tokio::test]
    #[ignore = "requires live music catalogs"]
    async fn live_backup_ranges() {
        let metadata = "title=Unlucky+%28Work+in+progress%29&artist=deadmau5&duration=362&recovery=1";
        let start = stream("sc:0", Some("bytes=0-32767"), Some(metadata)).await;
        assert_eq!(start.status, 206);
        assert!(cache::audio_header(&start.body));
        assert_eq!(start.body.len(), 32768);
        let seek = stream("sc:0", Some("bytes=32768-65535"), Some(metadata)).await;
        assert_eq!(seek.status, 206);
        assert_eq!(seek.body.len(), 32768);
        assert_eq!(start.mime, seek.mime);
        assert_ne!(start.body, seek.body);
        assert!(seek.headers[0].1.starts_with("bytes 32768-65535/"));
    }
}
