mod artist;
pub mod client;
mod collection;
mod counts;
mod queue;
pub mod ranking;
mod results;
mod text;
pub mod thumbnail;
mod track;

use crate::error::{Error, Result};
use crate::sources::model::{ArtistPage, AudioVariant, Collection, Credit, Hit, Track};
use client::{music, request, WEB};
use ranking::{is_junk_video, matches_well};
use regex::Regex;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Filter {
    All,
    Songs,
    Videos,
}

fn params(filter: Filter) -> Option<&'static str> {
    match filter {
        Filter::All => None,
        Filter::Songs => Some("EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D"),
        Filter::Videos => Some("EgWKAQIQAWoKEAkQBRAKEAMQBA%3D%3D"),
    }
}

async fn search_raw(query: &str, filter: Filter) -> Result<Vec<Hit>> {
    let mut body = json!({ "query": query });
    if let Some(p) = params(filter) {
        body["params"] = p.into();
    }
    Ok(results::map_search(&music("search", body).await?))
}

fn names(t: &Track) -> Vec<String> {
    t.artists.iter().map(|a| a.name.clone()).collect()
}

pub async fn search(query: &str, songs_only: bool) -> Result<Vec<Hit>> {
    let (mixed, songs, videos) = tokio::join!(search_raw(query, Filter::All), search_raw(query, Filter::Songs), search_raw(query, Filter::Videos));
    if let (Err(e), Err(_), Err(_)) = (&mixed, &songs, &videos) {
        return Err(Error::msg(e.to_string()));
    }
    let mixed = mixed.unwrap_or_default();
    let only_tracks = |r: Result<Vec<Hit>>| -> Vec<Track> { r.unwrap_or_default().into_iter().filter_map(|h| h.as_track().cloned()).collect() };
    let songs = only_tracks(songs);
    let mut videos = only_tracks(videos);
    for video in &mut videos {
        video.audio_variant.get_or_insert(AudioVariant::MusicVideo);
    }
    let detail: HashMap<String, Track> = songs.iter().chain(&videos).map(|t| (t.id.clone(), t.clone())).collect();
    let matches = |t: &Track| matches_well(query, &t.title, &names(t));

    let mut out: Vec<Hit> = Vec::new();
    let mut seen = HashSet::new();
    let mut add = |mut hit: Hit| {
        if !seen.insert(hit.key()) {
            return;
        }
        if let Hit::Track(t) = &mut hit {
            if let Some(d) = detail.get(&t.id) {
                if t.duration_ms == 0 && d.duration_ms > 0 {
                    *t = d.clone();
                }
                t.audio_variant = t.audio_variant.or(d.audio_variant);
            }
        }
        out.push(hit);
    };

    let top = mixed.first().cloned();
    if !songs_only {
        if let Some(top) = top.clone().filter(|t| t.as_track().is_none()) {
            add(top);
        }
    }
    songs.iter().filter(|t| matches(t)).for_each(|t| add(Hit::Track(t.clone())));
    if !songs_only {
        mixed.iter().cloned().for_each(&mut add);
    } else if let Some(Hit::Track(t)) = top {
        if matches(&t) && !is_junk_video(&t.title, query) {
            add(Hit::Track(t));
        }
    }
    videos.iter().filter(|v| !is_junk_video(&v.title, query) && matches(v)).for_each(|v| add(Hit::Track(v.clone())));
    songs.iter().filter(|t| !matches(t)).for_each(|t| add(Hit::Track(t.clone())));
    Ok(out)
}

pub async fn track(video_id: &str) -> Result<Track> {
    if let Ok(body) = music("next", json!({ "videoId": video_id })).await {
        if let Some(t) = queue::track_item(&body, video_id).and_then(queue::map_track_details) {
            return Ok(t);
        }
    }
    let found = search(video_id, true).await.unwrap_or_default();
    found
        .into_iter()
        .find_map(|h| match h {
            Hit::Track(t) if t.id == video_id => Some(t),
            _ => None,
        })
        .ok_or(Error::not_found("Track"))
}

pub async fn radio(video_id: &str, k: usize) -> Result<Vec<Track>> {
    let body = music("next", json!({ "videoId": video_id, "playlistId": format!("RDAMVM{video_id}") })).await?;
    let mut items: Vec<Track> = queue::queue_items(&body).into_iter().filter_map(queue::map_queue_track).collect();
    if items.is_empty() {
        let body = music("next", json!({ "videoId": video_id })).await?;
        items = queue::queue_items(&body).into_iter().filter_map(queue::map_queue_track).collect();
    }
    items.truncate(k);
    Ok(items)
}

async fn browse(browse_id: &str, params: Option<&str>) -> Result<Value> {
    let mut body = json!({ "browseId": browse_id });
    if let Some(p) = params {
        body["params"] = p.into();
    }
    music("browse", body).await
}

pub async fn artist(artist_id: &str) -> Result<ArtistPage> {
    let body = browse(artist_id, None).await?;
    let mut page = artist::map_artist(artist_id, &body).ok_or(Error::not_found("Artist"))?;
    let me = Credit::new(Some(page.id.clone()), page.name.clone());
    let (albums_ref, singles_ref) = artist::discography_refs(&body);
    let top = artist::top_songs_ref(&body);
    let (all_songs, albums, singles) = tokio::join!(
        async {
            match &top {
                Some(r) => {
                    browse(&r.browse_id, r.params.as_deref()).await.map(|b| collection::browse_tracks(&b, std::slice::from_ref(&me), false)).unwrap_or_default()
                }
                None => vec![],
            }
        },
        async {
            match &albums_ref {
                Some(r) => browse(&r.browse_id, r.params.as_deref()).await.map(|b| artist::map_discography(&b, false)).unwrap_or_default(),
                None => vec![],
            }
        },
        async {
            match &singles_ref {
                Some(r) => browse(&r.browse_id, r.params.as_deref()).await.map(|b| artist::map_discography(&b, true)).unwrap_or_default(),
                None => vec![],
            }
        },
    );
    if !albums.is_empty() {
        page.albums = albums;
    }
    if !singles.is_empty() {
        page.singles = singles;
    }
    if !all_songs.is_empty() {
        page.tracks = all_songs;
    } else if page.tracks.is_empty() {
        if let Some(channel) = artist::channel_id(artist_id, &body) {
            if let Ok(b) = request("browse", json!({ "browseId": format!("VLUU{}", &channel[2..]) }), &WEB).await {
                page.tracks = artist::map_channel_uploads(&b, &me);
            }
        }
    }
    Ok(page)
}

pub fn is_album_playlist_id(id: &str) -> bool {
    id.starts_with("OLAK5uy_")
}

static ALBUM_BROWSE_ID: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"MPREb_[\w-]+").unwrap());

pub async fn album(album_id: &str) -> Result<Collection> {
    let browse_id = if is_album_playlist_id(album_id) {
        let body = browse(&format!("VL{album_id}"), None).await?;
        ALBUM_BROWSE_ID.find(&body.to_string()).map(|m| m.as_str().to_owned()).ok_or(Error::not_found("Album"))?
    } else {
        album_id.to_owned()
    };
    collection::map_album(&browse_id, &browse(&browse_id, None).await?).ok_or(Error::not_found("Album"))
}

static BROWSE_PREFIX: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^(VL|MPRE|UC|FE)").unwrap());

pub async fn playlist(playlist_id: &str) -> Result<Collection> {
    let browse_id = if BROWSE_PREFIX.is_match(playlist_id) { playlist_id.to_owned() } else { format!("VL{playlist_id}") };
    collection::map_playlist(playlist_id, &browse(&browse_id, None).await?).ok_or(Error::not_found("Playlist"))
}
