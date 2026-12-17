use super::Media;
use sha2::{Digest, Sha256};
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::LazyLock;
use std::time::Duration;
use tokio::sync::{Mutex, Semaphore};

const MAX_FILE: usize = 2 * 1024 * 1024;
const MAX_CACHE: u64 = 64 * 1024 * 1024;
const TTL: Duration = Duration::from_secs(14 * 86400);
static HTTP: LazyLock<reqwest::Client> =
    LazyLock::new(|| reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(8)).build().unwrap());
static DOWNLOADS: Semaphore = Semaphore::const_new(4);
static LOCKS: [Mutex<()>; 128] = [const { Mutex::const_new(()) }; 128];
static WRITES: AtomicUsize = AtomicUsize::new(0);

fn allowed(url: &url::Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && matches!(
            url.host_str(),
            Some(
                "api.somafm.com" | "somafm.com" | "lh3.googleusercontent.com" | "yt3.googleusercontent.com" | "yt3.ggpht.com" | "i.ytimg.com" | "i1.sndcdn.com"
            )
        )
}

fn mime(data: &[u8]) -> Option<&'static str> {
    match data {
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [0x89, b'P', b'N', b'G', 13, 10, 26, 10, ..] => Some("image/png"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        [b'G', b'I', b'F', b'8', b'7' | b'9', b'a', ..] => Some("image/gif"),
        _ => None,
    }
}

async fn download(url: url::Url) -> Option<Vec<u8>> {
    let _slot = DOWNLOADS.acquire().await.ok()?;
    let mut res = HTTP.get(url).send().await.ok()?;
    if !res.status().is_success() || res.content_length().is_some_and(|len| len > MAX_FILE as u64) {
        return None;
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = res.chunk().await.ok()? {
        if bytes.len() + chunk.len() > MAX_FILE {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    mime(&bytes)?;
    Some(bytes)
}

fn prune(dir: &Path, budget: u64) {
    let Ok(files) = std::fs::read_dir(dir) else { return };
    let mut items: Vec<_> = files
        .flatten()
        .filter_map(|file| {
            let meta = file.metadata().ok()?;
            Some((meta.modified().ok()?, meta.len(), file.path()))
        })
        .collect();
    let mut size: u64 = items.iter().map(|(_, len, _)| len).sum();
    if size <= budget {
        return;
    }
    items.sort_unstable_by_key(|item| item.0);
    for (_, len, path) in items {
        if std::fs::remove_file(path).is_ok() {
            size -= len;
        }
        if size <= budget {
            break;
        }
    }
}

async fn cached(dir: &Path, url: url::Url) -> Option<Vec<u8>> {
    let hash = Sha256::digest(url.as_str().as_bytes());
    let _guard = LOCKS[hash[0] as usize % LOCKS.len()].lock().await;
    let path = dir.join(hex::encode(hash));
    let mut stale = None;
    if let Ok(meta) = tokio::fs::metadata(&path).await {
        if meta.len() <= MAX_FILE as u64 {
            stale = tokio::fs::read(&path).await.ok().filter(|data| mime(data).is_some());
            if stale.is_some() && meta.modified().is_ok_and(|time| time.elapsed().is_ok_and(|age| age < TTL)) {
                return stale;
            }
        }
    }
    let Some(bytes) = download(url).await else { return stale };
    if tokio::fs::create_dir_all(dir).await.is_ok() && tokio::fs::write(&path, &bytes).await.is_ok() && WRITES.fetch_add(1, Ordering::Relaxed) % 32 == 0 {
        let folder = dir.to_owned();
        tokio::task::spawn_blocking(move || prune(&folder, MAX_CACHE));
    }
    Some(bytes)
}

pub(super) async fn serve(name: &str) -> Media {
    let Some(url) = url::Url::parse(name).ok().filter(allowed) else { return Media::error(400, "Invalid artwork") };
    let dir = crate::paths::data("cache").join("artwork");
    let Some(body) = cached(&dir, url).await else { return Media::error(404, "Artwork unavailable") };
    Media { status: 200, mime: mime(&body).unwrap().into(), headers: vec![("cache-control", "private, max-age=86400".into())], body }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_public_artwork_and_raster_images() {
        for address in ["http://somafm.com/", "https://api.somafm.com.invalid/", "https://user@i.ytimg.com/", "https://somafm.com:8080/"] {
            assert!(!allowed(&url::Url::parse(address).unwrap()));
        }
        assert!(allowed(&url::Url::parse("https://api.somafm.com/logos/256/beatblender256.png?v=3").unwrap()));
        assert!(mime(b"<html>").is_none());
        assert!(mime(b"<svg>").is_none());
        assert_eq!(mime(b"RIFF1234WEBP"), Some("image/webp"));
    }

    #[tokio::test]
    async fn fresh_artwork_works_offline_and_prunes_to_budget() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let url = url::Url::parse("https://offline.invalid/logo?v=1").unwrap();
        let path = dir.join(hex::encode(Sha256::digest(url.as_str().as_bytes())));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&path, b"GIF89atest").unwrap();
        assert_eq!(cached(&dir, url).await.unwrap(), b"GIF89atest");
        prune(&dir, 9);
        assert!(!path.exists());
        std::fs::remove_dir(dir).unwrap();
    }

    #[tokio::test]
    #[ignore = "requires live radio catalog"]
    async fn live_radio_artwork() {
        let url = url::Url::parse("https://api.somafm.com/logos/256/beatblender256.png?v=1299122861").unwrap();
        let body = download(url).await.unwrap();
        assert_eq!(mime(&body), Some("image/png"));
    }
}
