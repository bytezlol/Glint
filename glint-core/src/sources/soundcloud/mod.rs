mod api;
mod mappers;
pub mod stream;

use crate::error::{Error, Result};
use crate::json::{arr, num, trimmed};
use crate::sources::model::{ArtistPage, Collection, Hit, Track};
pub use api::{get, get_json};
use mappers::{artist_of, map_track, map_tracks, release, release_kind, set_cover, year};
pub use mappers::{cover, playlist_id, user_id};
use regex::Regex;
use serde_json::Value;
use std::collections::HashSet;
use std::sync::LazyLock;

static USER_ID: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^sc_user_(\d+)$").unwrap());
static PLAYLIST_ID: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^sc_playlist_(\d+)$").unwrap());
static TRACK_ID: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^(?:sc:|soundcloud:(?:tracks?:)?)?(\d+)$").unwrap());
static URL: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^(?:https?://)?(?:www\.|m\.|on\.)?soundcloud\.com/\S+$").unwrap());

pub fn parse_user_id(id: &str) -> Option<&str> {
    USER_ID.captures(id.trim()).and_then(|c| c.get(1)).map(|m| m.as_str())
}

pub fn parse_playlist_id(id: &str) -> Option<&str> {
    PLAYLIST_ID.captures(id.trim()).and_then(|c| c.get(1)).map(|m| m.as_str())
}

pub fn parse_track_id(id: &str) -> Option<&str> {
    TRACK_ID.captures(id.trim()).and_then(|c| c.get(1)).map(|m| m.as_str())
}

pub fn is_url(value: &str) -> bool {
    URL.is_match(value.trim())
}

pub struct SearchHit {
    pub track: Track,
}

fn full_track(t: &Value) -> bool {
    let policy = t["policy"].as_str().unwrap_or_default();
    t["streamable"] != false && !policy.eq_ignore_ascii_case("SNIP") && !policy.eq_ignore_ascii_case("BLOCK")
}

#[test]
fn excludes_previews_from_related_tracks() {
    assert!(!full_track(&serde_json::json!({"policy":"SNIP"})));
    assert!(!full_track(&serde_json::json!({"policy":"block"})));
    assert!(!full_track(&serde_json::json!({"streamable":false})));
    assert!(full_track(&serde_json::json!({"streamable":true,"policy":"ALLOW"})));
}

pub async fn search(query: &str) -> Result<Vec<SearchHit>> {
    let body = get_json("/search/tracks", &[("q", query), ("limit", "20")]).await?;
    Ok(arr(&body["collection"])
        .iter()
        .filter(|t| full_track(t))
        .filter(|t| trimmed(&t["user"]["username"]).is_some())
        .filter_map(|t| map_track(t).map(|track| SearchHit { track }))
        .collect())
}

async fn listing(path: &str, limit: &str) -> Vec<Value> {
    get_json(path, &[("limit", limit), ("linked_partitioning", "1")]).await.map(|b| arr(&b["collection"]).to_vec()).unwrap_or_default()
}

pub async fn artist(artist_id: &str) -> Result<ArtistPage> {
    let id = parse_user_id(artist_id).ok_or_else(|| Error::msg("Artist is not a SoundCloud id."))?;
    let (user_path, top_path, tracks_path, albums_path) =
        (format!("/users/{id}"), format!("/users/{id}/toptracks"), format!("/users/{id}/tracks"), format!("/users/{id}/albums"));
    let (user, top, uploads, sets) =
        tokio::join!(get_json(&user_path, &[]), listing(&top_path, "10"), listing(&tracks_path, "50"), listing(&albums_path, "50"));
    let user = user?;
    let me = artist_of(&user).ok_or(Error::not_found("Artist"))?;
    let mut seen = HashSet::new();
    let tracks = map_tracks(&top).into_iter().chain(map_tracks(&uploads)).filter(|t| seen.insert(t.id.clone())).collect();
    let mut page = ArtistPage {
        id: me.id.clone().unwrap_or_default(),
        name: trimmed(&user["full_name"]).unwrap_or(me.name),
        bio: trimmed(&user["description"]),
        cover: cover(&user["avatar_url"]),
        followers: user["followers_count"].as_u64(),
        verified: user["verified"] == true,
        banner: user["visuals"]["visuals"][0]["visual_url"].as_str().filter(|u| !u.is_empty()).map(str::to_owned),
        tracks,
        ..Default::default()
    };
    for raw in &sets {
        let Some(mut r) = release(raw) else { continue };
        match release_kind(raw) {
            None => page.albums.push(r),
            kind => {
                r.kind = kind;
                page.singles.push(r);
            }
        }
    }
    Ok(page)
}

async fn hydrate(raw: Vec<Value>) -> Vec<Value> {
    let stubs: Vec<String> =
        raw.iter().filter(|t| t["id"].is_number() && !t["title"].is_string()).filter_map(|t| t["id"].as_u64()).map(|id| id.to_string()).collect();
    let mut found = std::collections::HashMap::new();
    for chunk in stubs.chunks(50) {
        let ids = chunk.join(",");
        if let Ok(list) = get("/tracks", &[("ids", &ids)]).await {
            if let Ok(body) = list.json::<Value>().await {
                for t in arr(&body) {
                    if let Some(id) = t["id"].as_u64() {
                        found.insert(id, t.clone());
                    }
                }
            }
        }
    }
    raw.into_iter().map(|t| t["id"].as_u64().and_then(|id| found.get(&id).cloned()).unwrap_or(t)).collect()
}

pub async fn set(set_id: &str) -> Result<Collection> {
    let id = parse_playlist_id(set_id).ok_or_else(|| Error::msg("Playlist is not a SoundCloud id."))?;
    let record = get_json(&format!("/playlists/{id}"), &[("representation", "full")]).await?;
    let raw = hydrate(arr(&record["tracks"]).to_vec()).await;
    let title = trimmed(&record["title"]).ok_or(Error::not_found("Playlist"))?;
    let tracks = map_tracks(&raw);
    let mut with_tracks = record.clone();
    with_tracks["tracks"] = Value::Array(raw);
    let owner = artist_of(&record["user"]);
    Ok(Collection {
        id: playlist_id(id),
        cover: set_cover(&with_tracks),
        year: year(&record),
        track_count: num(&record["track_count"]).map(|n| n as u32).or(Some(tracks.len() as u32)),
        author: owner.as_ref().map(|a| a.name.clone()),
        artists: owner.into_iter().collect(),
        description: trimmed(&record["description"]),
        title,
        tracks,
    })
}

pub async fn track(id: &str) -> Result<Track> {
    let numeric = parse_track_id(id).ok_or_else(|| Error::msg("Track is not a SoundCloud id."))?;
    map_track(&get_json(&format!("/tracks/{numeric}"), &[]).await?).ok_or(Error::not_found("Track"))
}

pub async fn radio(id: &str, k: usize) -> Result<Vec<Track>> {
    let numeric = parse_track_id(id).ok_or_else(|| Error::msg("Track is not a SoundCloud id."))?;
    let related = listing(&format!("/tracks/{numeric}/related"), &k.to_string()).await;
    Ok(related.iter().filter(|t| full_track(t)).filter_map(map_track).take(k).collect())
}

pub async fn search_people_and_sets(query: &str) -> (Vec<Value>, Vec<Value>) {
    let (user_params, set_params) = ([("q", query), ("limit", "6")], [("q", query), ("limit", "8")]);
    let (users, sets) = tokio::join!(get_json("/search/users", &user_params), get_json("/search/playlists", &set_params));
    (users.map(|b| arr(&b["collection"]).to_vec()).unwrap_or_default(), sets.map(|b| arr(&b["collection"]).to_vec()).unwrap_or_default())
}

pub async fn resolve_url(value: &str) -> Result<Option<Hit>> {
    let raw = if value.starts_with("http") { value.to_owned() } else { format!("https://{value}") };
    let mut url = url::Url::parse(&raw).map_err(|_| Error::msg("Not a SoundCloud link."))?;
    if url.host_str() == Some("on.soundcloud.com") {
        if let Ok(res) = crate::http::client().get(url.as_str()).send().await {
            url = res.url().clone();
        }
    }
    let canonical = format!("https://soundcloud.com{}", url.path());
    let record = get_json("/resolve", &[("url", &canonical)]).await?;
    Ok(match record["kind"].as_str() {
        Some("user") => artist_of(&record).map(|a| Hit::Artist { id: a.id.unwrap_or_default(), name: a.name, cover: cover(&record["avatar_url"]) }),
        Some("track") => map_track(&record).map(Hit::Track),
        Some("playlist") => {
            let id = record["id"].as_u64().map(playlist_id);
            let title = trimmed(&record["title"]);
            let owner = artist_of(&record["user"]);
            match (id, title) {
                (Some(id), Some(title)) if record["is_album"] == true || trimmed(&record["set_type"]).is_some() => {
                    Some(Hit::Album { id, title, artists: owner.into_iter().collect(), year: year(&record), cover: set_cover(&record) })
                }
                (Some(id), Some(title)) => Some(Hit::Playlist { id, title, author: owner.map(|a| a.name), cover: set_cover(&record) }),
                _ => None,
            }
        }
        _ => None,
    })
}
