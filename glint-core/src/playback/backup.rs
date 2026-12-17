use super::{soundcloud_only, youtube, Resolved};
use crate::error::{Error, Result};
use crate::http::client;
use crate::sources::{self, matching, soundcloud, ytmusic, RemoteTrack, Source};
use futures_util::{future::select_ok, FutureExt};
use regex::Regex;
use serde_json::Value;
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};
use tokio::time::timeout;

pub struct Metadata {
    title: String,
    artist: String,
    duration: f64,
}

static EDIT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)\b(slowed|sped[ -]?up|nightcore|remix|karaoke|instrumental|cover|acoustic|live|bootleg|mashup|8d|radio edit|extended mix)\b").unwrap()
});

fn edits(title: &str) -> std::collections::BTreeSet<String> {
    EDIT.find_iter(title).map(|m| m.as_str().to_lowercase().replace([' ', '-'], "")).collect()
}

impl Metadata {
    pub fn from_query(query: &str) -> Option<Self> {
        let mut info = Self { title: String::new(), artist: String::new(), duration: 0.0 };
        for (key, value) in url::form_urlencoded::parse(query.as_bytes()) {
            match key.as_ref() {
                "title" => info.title = value.trim().chars().take(200).collect(),
                "artist" => info.artist = value.trim().chars().take(120).collect(),
                "duration" => info.duration = value.parse::<f64>().ok().filter(|n| n.is_finite() && *n > 0.0).unwrap_or_default(),
                _ => {}
            }
        }
        (!info.title.is_empty() && !info.artist.is_empty()).then_some(info)
    }

    fn query(&self) -> String {
        let (title, artist) = split_upload(&self.title, &self.artist);
        if title.to_lowercase().contains(&artist.to_lowercase()) {
            self.title.clone()
        } else {
            format!("{title} {artist}")
        }
    }

    fn score(&self, title: &str, artist: &str, duration: f64) -> Option<f64> {
        let close = self.duration > 0.0 && duration > 0.0;
        if close && (self.duration - duration).abs() > 8.0 {
            return None;
        }
        let (want_title, want_artist) = split_upload(&self.title, &self.artist);
        let (got_title, got_artist) = split_upload(title, artist);
        if edits(want_title) != edits(got_title) || want_artist.eq_ignore_ascii_case("unknown artist") {
            return None;
        }
        let artist_match = matching::overlap(want_artist, got_artist);
        let want = matching::core_title(&EDIT.replace_all(want_title, ""));
        let got = matching::core_title(&EDIT.replace_all(got_title, ""));
        if want.is_empty() || got.is_empty() || artist_match < 0.75 || matching::overlap(&want, &got) < 0.8 {
            return None;
        }
        if want != got && (!close || matching::overlap(&got, &want) < 0.6) {
            return None;
        }
        Some(artist_match + if want == got { 2.0 } else { 0.0 } + if close { 1.0 } else { 0.0 })
    }
}

fn split_upload<'a>(title: &'a str, artist: &'a str) -> (&'a str, &'a str) {
    for sep in [" - ", " – ", " — ", " ◇ ", " ♢ ", " ⟡ ", " ◊ ", " ⋄ "] {
        if let Some((credit, song)) = title.split_once(sep) {
            if !EDIT.find(song).is_some_and(|m| m.start() == 0) {
                return (song, credit);
            }
        }
    }
    (title, artist)
}

async fn catalog(id: &str, info: &Metadata, source: Source) -> Result<Resolved> {
    let query = info.query();
    let candidates: Vec<RemoteTrack> = match source {
        Source::Youtube => {
            ytmusic::search(&query, true).await?.iter().filter_map(|h| h.as_track()).filter(|t| t.playable()).map(|t| sources::remote(t, source)).collect()
        }
        Source::Soundcloud => soundcloud::search(&query).await?.iter().map(|h| sources::remote(&h.track, source)).collect(),
    };
    let mut ranked: Vec<_> =
        candidates.iter().filter(|t| t.id != id).filter_map(|t| info.score(&t.title, &t.artist, t.duration).map(|score| (score, t))).collect();
    ranked.sort_by(|a, b| b.0.total_cmp(&a.0));
    for (_, t) in ranked.into_iter().take(2) {
        let attempt = async {
            match t.id.strip_prefix("yt:") {
                Some(video) => youtube(video).await,
                None => soundcloud_only(&t.id).await,
            }
        };
        if let Ok(Ok(stream)) = timeout(Duration::from_secs(8), attempt).await {
            return Ok(stream);
        }
    }
    Err(Error::not_found("Matching track"))
}

fn audius_match<'a>(info: &Metadata, tracks: &'a [Value]) -> Option<&'a str> {
    tracks
        .iter()
        .filter_map(|t| {
            let id = t["id"].as_str()?;
            if id.is_empty()
                || !id.bytes().all(|b| b.is_ascii_alphanumeric())
                || t["is_streamable"] != true
                || t["access"]["stream"] == false
                || t["is_stream_gated"] == true
            {
                return None;
            }
            let score = info.score(t["title"].as_str()?, t["user"]["name"].as_str()?, t["duration"].as_f64()?)?;
            Some((score, id))
        })
        .max_by(|a, b| a.0.total_cmp(&b.0))
        .map(|(_, id)| id)
}

async fn audius(info: &Metadata) -> Result<Resolved> {
    let body: Value = client()
        .get("https://api.audius.co/v1/tracks/search")
        .query(&[("query", info.query().as_str()), ("limit", "16"), ("app_name", "Glint")])
        .timeout(Duration::from_secs(5))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let id = audius_match(info, crate::json::arr(&body["data"])).ok_or_else(|| Error::not_found("Audius track"))?;
    let url = format!("https://api.audius.co/v1/tracks/{id}/stream?app_name=Glint");
    let mime = super::probe(&url, None).await?.unwrap_or_else(|| "audio/mpeg".into());
    Ok(Resolved::Url { url, mime, user_agent: None, expires: Instant::now() + Duration::from_secs(180), cacheable: false })
}

async fn signed_in(video: &str) -> Result<Resolved> {
    let (bytes, mime) = crate::host::signed_in_audio(video).await?;
    if !crate::cache::audio_header(&bytes) {
        return Err(Error::msg("Expected account audio"));
    }
    Ok(Resolved::Bytes { bytes: Arc::new(bytes), mime })
}

async fn alternatives(id: &str, metadata: Option<&Metadata>) -> Result<Resolved> {
    let fetched;
    let info = match metadata {
        Some(info) => info,
        None => {
            let t = sources::track(id).await?;
            fetched = Metadata { title: t.title, artist: t.artists.first().map(|a| a.name.clone()).unwrap_or(t.artist), duration: t.duration };
            &fetched
        }
    };
    let (result, _) = select_ok(vec![catalog(id, info, Source::Soundcloud).boxed(), audius(info).boxed(), catalog(id, info, Source::Youtube).boxed()]).await?;
    Ok(result)
}

pub async fn find(id: &str, metadata: Option<&Metadata>) -> Result<Resolved> {
    let mut jobs = vec![alternatives(id, metadata).boxed()];
    if let Some(video) = id.strip_prefix("yt:").filter(|_| crate::youtube::auth::is_signed_in()) {
        jobs.push(signed_in(video).boxed());
    }
    let (result, _) = timeout(Duration::from_secs(18), select_ok(jobs)).await.map_err(|_| Error::msg("Backup search timed out"))??;
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn use_existing_metadata_and_preserve_edits() {
        let song = Metadata::from_query("title=molina+%E2%97%8A+hey+kids+%7C+slowed&artist=Uploader&duration=245").unwrap();
        assert!(song.score("Hey Kids (Slowed)", "Molina", 244.0).is_some());
        assert!(song.score("Hey Kids", "Molina", 244.0).is_none());
        assert!(song.score("Hey Kids (Slowed)", "Another artist", 245.0).is_none());
        assert!(song.score("Hey Kids (Slowed Remix)", "Molina", 245.0).is_none());
        assert!(song.score("Hey Kids (Slowed)", "Molina", 30.0).is_none());
        assert!(Metadata::from_query("title=No+artist").is_none());
    }

    #[test]
    fn cross_platform_matches_require_the_same_recording() {
        let song = Metadata::from_query("title=NOBLE+%28with+Kid+LAROI%29&artist=Artist&duration=178").unwrap();
        assert!(song.score("Artist - NOBLE (Official Audio)", "Uploads", 178.0).is_some());
        assert!(song.score("NOBLE (Cover)", "Artist", 178.0).is_none());
        assert!(song.score("Different song", "Artist", 178.0).is_none());
    }

    #[test]
    fn audius_rejects_gated_disabled_or_mismatched_results() {
        let song = Metadata::from_query("title=Test&artist=Artist&duration=150").unwrap();
        let valid = json!({"title":"Test","user":{"name":"Artist"},"duration":150,"is_streamable":true,"id":"a12"});
        for (field, value) in [
            ("is_streamable", json!(false)),
            ("is_stream_gated", json!(true)),
            ("access", json!({"stream": false})),
            ("duration", json!(30)),
            ("title", json!("Other")),
            ("id", json!("../")),
        ] {
            let mut denied = valid.clone();
            denied[field] = value;
            assert_eq!(audius_match(&song, &[denied]), None);
        }
        assert_eq!(audius_match(&song, &[valid]), Some("a12"));
    }

    #[tokio::test]
    #[ignore = "live Audius catalog and stream"]
    async fn live_audius() {
        let song = Metadata::from_query("title=Unlucky+%28Work+in+progress%29&artist=deadmau5&duration=362").unwrap();
        assert!(audius(&song).await.is_ok());
    }
}
