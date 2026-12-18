use super::counts::{is_play_count, plays_of};
use super::text::{artists_of, only_artists, runs, runs_to_album, runs_to_artists, text};
use super::thumbnail::cover;
use super::track::{has_explicit_badge, parse_duration_ms};
use crate::json::arr;
use crate::sources::model::{AudioVariant, Credit, Track};
use serde_json::Value;

fn variant(row: &Value) -> Option<AudioVariant> {
    let watch = &row["navigationEndpoint"]["watchEndpoint"];
    let kind = watch["watchEndpointMusicSupportedConfigs"]["watchEndpointMusicConfig"]["musicVideoType"].as_str()?;
    matches!(kind, "MUSIC_VIDEO_TYPE_OMV" | "MUSIC_VIDEO_TYPE_UGC").then_some(AudioVariant::MusicVideo)
}

fn panel(raw: &Value) -> Option<&Value> {
    let p = &raw["playlistPanelVideoRenderer"];
    p.is_object().then_some(p)
}

#[test]
fn distinguishes_video_from_audio_in_queue() {
    let row = |kind: &str| serde_json::json!({
        "navigationEndpoint": {"watchEndpoint": {"watchEndpointMusicSupportedConfigs": {
            "watchEndpointMusicConfig": {"musicVideoType": kind}
        }}}
    });
    assert!(matches!(variant(&row("MUSIC_VIDEO_TYPE_OMV")), Some(AudioVariant::MusicVideo)));
    assert!(matches!(variant(&row("MUSIC_VIDEO_TYPE_UGC")), Some(AudioVariant::MusicVideo)));
    assert!(variant(&row("MUSIC_VIDEO_TYPE_ATV")).is_none());
    assert!(variant(&Value::Null).is_none());
}

#[test]
fn omits_only_explicitly_unplayable_queue_items() {
    let mut entry = serde_json::json!({"videoId":"abcdefghijk", "title":{"simpleText":"Example"}});
    assert!(map_queue_track(&entry).is_some());
    entry["isPlayable"] = Value::Bool(false);
    assert!(map_queue_track(&entry).is_none());
}

fn byline(r: &Value) -> &Value {
    ["longBylineText", "shortBylineText", "bylineText"].iter().map(|k| &r[*k]).find(|v| v.is_object()).unwrap_or(&Value::Null)
}

pub fn queue_items(response: &Value) -> Vec<&Value> {
    let single = &response["contents"]["singleColumnMusicWatchNextResultsRenderer"];
    for tab in arr(&single["tabbedRenderer"]["watchNextTabbedResultsRenderer"]["tabs"]) {
        let items = arr(&tab["tabRenderer"]["content"]["musicQueueRenderer"]["content"]["playlistPanelRenderer"]["contents"]);
        if !items.is_empty() {
            return items.iter().collect();
        }
    }
    let direct = arr(&single["playlistPanelRenderer"]["contents"]);
    if !direct.is_empty() {
        return direct.iter().collect();
    }
    arr(&response["contents"]["twoColumnWatchNextResults"]["playlist"]["playlist"]["contents"]).iter().collect()
}

pub fn track_item<'a>(response: &'a Value, video_id: &str) -> Option<&'a Value> {
    let items = queue_items(response);
    items
        .iter()
        .find(|i| panel(i).is_some_and(|p| p["selected"] == true))
        .or_else(|| items.iter().find(|i| panel(i).is_some_and(|p| p["videoId"] == video_id)))
        .copied()
}

pub fn map_queue_track(raw: &Value) -> Option<Track> {
    let r = panel(raw).unwrap_or(raw);
    if r["isPlayable"] == false {
        return None;
    }
    let id = r["videoId"].as_str()?.to_owned();
    let title = text(&r["title"])?;
    let by = byline(r);
    let by_runs = runs(by);
    let mut artists = artists_of(&by_runs);
    if artists.is_empty() {
        let name = text(by).map(|t| t.split('•').next().unwrap_or(&t).trim().to_owned()).filter(|t| !t.is_empty());
        artists.push(Credit::new(None, name.unwrap_or_else(|| "Unknown Artist".into())));
    }
    let length = text(&r["lengthText"]).or_else(|| text(&r["duration"])).unwrap_or_default();
    Some(Track {
        album: runs_to_album(&by_runs),
        duration_ms: parse_duration_ms(&length).unwrap_or(0),
        cover: cover(&r["thumbnail"], false),
        explicit: has_explicit_badge(r),
        plays: plays_of(&by_runs),
        audio_variant: variant(r),
        id,
        title,
        artists,
        ..Default::default()
    })
}

pub fn map_track_details(raw: &Value) -> Option<Track> {
    let r = panel(raw)?;
    let id = r["videoId"].as_str()?.to_owned();
    let title = text(&r["title"])?;
    let by = byline(r);
    let by_runs = runs(by);
    let mut credited = only_artists(&by_runs);
    if credited.is_empty() {
        credited = runs_to_artists(&by_runs, |k| k == Some("MUSIC_PAGE_TYPE_USER_CHANNEL"));
    }
    if credited.is_empty() {
        let plain = by_runs
            .iter()
            .filter_map(|r| r["text"].as_str().map(str::trim))
            .find(|t| !t.is_empty() && *t != "•" && !(t.len() == 4 && t.bytes().all(|b| b.is_ascii_digit())) && !is_play_count(t))
            .map(str::to_owned)
            .or_else(|| text(by))
            .unwrap_or_else(|| "Unknown Artist".into());
        credited.push(Credit::new(None, plain));
    }
    Some(Track {
        album: runs_to_album(&by_runs),
        duration_ms: parse_duration_ms(&text(&r["lengthText"]).unwrap_or_default()).unwrap_or(0),
        cover: cover(&r["thumbnail"], false),
        explicit: has_explicit_badge(r),
        plays: plays_of(&by_runs),
        audio_variant: variant(r),
        id,
        title,
        artists: credited,
        ..Default::default()
    })
}
