use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::LazyLock;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::watch;

pub const APP_ID: &str = "1577395161439281162";

const LINK_PAGE: &str = "https://useglint.lol/l";

const GET_GLINT: &str = "https://github.com/bytezlol/Glint/releases/latest";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Look {
    pub status: String,
    pub timeline: bool,
    pub artwork: bool,
    pub badge: bool,
    pub paused: bool,
    pub play_button: bool,
    pub get_button: bool,
}

impl Default for Look {
    fn default() -> Self {
        Self { status: "title".into(), timeline: true, artwork: true, badge: true, paused: false, play_button: true, get_button: false }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Song {
    pub id: Option<String>,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub cover: Option<String>,
    #[serde(default)]
    pub look: Look,

    pub duration: f64,
    pub position: f64,
    pub playing: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct Account {
    id: String,
    user: String,
    selected: bool,
}

#[derive(Serialize)]
pub struct Status {
    state: &'static str,
    user: Option<String>,
    id: Option<String>,
    accounts: Vec<Account>,
}

#[derive(Default)]
struct Presence {
    enabled: bool,
    selection: Option<Vec<String>>,
    clients: std::collections::BTreeMap<u8, (String, String)>,
    song: Option<(Song, tokio::time::Instant)>,
    generation: u64,
}

impl Presence {
    fn identify(&mut self, index: u8, generation: u64, user: &Value) -> bool {
        let Some(id) = user["id"].as_str().filter(|id| !id.is_empty()) else { return false };
        if !self.enabled || self.generation != generation {
            return false;
        }
        let name = user["username"].as_str().unwrap_or(id);
        let account = (id.to_owned(), name.to_owned());
        if self.clients.get(&index) == Some(&account) {
            return false;
        }
        self.clients.insert(index, account);
        true
    }

    fn selected(&self, index: u8) -> bool {
        let Some((id, _)) = self.clients.get(&index) else { return false };
        if !self.enabled || self.clients.range(..index).any(|(_, (other, _))| other == id) {
            return false;
        }
        match &self.selection {
            Some(ids) => ids.contains(id),
            None => self.clients.keys().next() == Some(&index),
        }
    }

    fn status(&self) -> Status {
        let mut accounts = Vec::new();
        if self.enabled {
            for (&index, (id, name)) in &self.clients {
                if !accounts.iter().any(|a: &Account| &a.id == id) {
                    accounts.push(Account { id: id.clone(), user: name.clone(), selected: self.selected(index) });
                }
            }
        }
        let primary = accounts.iter().find(|a| a.selected);
        Status {
            state: if !self.enabled {
                "off"
            } else if accounts.is_empty() {
                "no-discord"
            } else {
                "connected"
            },
            user: primary.map(|a| a.user.clone()),
            id: primary.map(|a| a.id.clone()),
            accounts,
        }
    }

    fn activity(&self, index: u8) -> Option<Value> {
        if !self.selected(index) {
            return None;
        }
        let (song, changed) = self.song.as_ref()?;
        if !shown(song) {
            return None;
        }
        let mut song = song.clone();
        if song.playing {
            song.position += changed.elapsed().as_secs_f64();
        }
        Some(activity(&song))
    }
}

static PRESENCE: LazyLock<watch::Sender<Presence>> = LazyLock::new(|| watch::channel(Presence::default()).0);

pub fn status() -> Status {
    PRESENCE.borrow().status()
}

pub fn set_song(song: Option<Song>) {
    PRESENCE.send_modify(|s| s.song = song.map(|song| (song, tokio::time::Instant::now())));
}

pub fn set_enabled(on: bool, accounts: Option<Vec<String>>, reconnect: bool) {
    PRESENCE.send_modify(|s| {
        s.enabled = on;
        s.selection = accounts;
        if reconnect || !on {
            s.generation += 1;
            s.clients.clear();
        }
    });
}

fn frame(op: u32, payload: &Value) -> Vec<u8> {
    let body = payload.to_string().into_bytes();
    let mut out = Vec::with_capacity(8 + body.len());
    out.extend_from_slice(&op.to_le_bytes());
    out.extend_from_slice(&(body.len() as u32).to_le_bytes());
    out.extend_from_slice(&body);
    out
}

fn clip(s: &str) -> String {
    let t = s.trim();

    if t.chars().count() < 2 {
        format!("{t}  ")
    } else {
        t.chars().take(128).collect()
    }
}

fn https(u: &Option<String>) -> Option<String> {
    u.as_ref().filter(|u| u.starts_with("https://") && u.len() <= 256).cloned()
}

fn link_ok(id: &Option<String>) -> Option<&str> {
    id.as_deref().filter(|id| crate::playback::is_playable_id(id))
}

fn shown(song: &Song) -> bool {
    song.playing || song.look.paused
}

fn activity(song: &Song) -> Value {
    let now = chrono::Utc::now().timestamp_millis() as f64;
    let look = &song.look;
    let display = match look.status.as_str() {
        "artist" => 1,
        "app" => 0,
        _ => 2,
    };
    let cover = https(&song.cover).filter(|_| look.artwork);
    let mut a = json!({
        "type": 2,
        "status_display_type": display,
        "details": clip(&song.title),
        "state": clip(&if song.playing { song.artist.clone() } else { format!("Paused · {}", song.artist) }),
        "assets": { "large_image": cover.clone().unwrap_or_else(|| "glint".into()) },
    });
    if let Some(album) = song.album.as_deref().filter(|a| !a.trim().is_empty()) {
        a["assets"]["large_text"] = json!(clip(album));
    }
    if look.badge && cover.is_some() {
        a["assets"]["small_image"] = json!("glint");
        a["assets"]["small_text"] = json!("Glint");
    }
    if look.timeline && song.playing && song.duration > 0.0 {
        a["timestamps"] = json!({ "start": (now - song.position * 1000.0) as i64, "end": (now + (song.duration - song.position) * 1000.0) as i64 });
    }
    let mut buttons = Vec::new();
    if let Some(id) = link_ok(&song.id).filter(|_| look.play_button) {
        let path = id.replacen(':', "/", 1);
        let t = song.position.max(0.0) as u64;
        let url = if song.playing { format!("{LINK_PAGE}/{path}?t={t}&at={}", (now / 1000.0) as i64) } else { format!("{LINK_PAGE}/{path}?t={t}") };
        buttons.push(json!({ "label": "Play on Glint", "url": url }));
    }
    if look.get_button {
        buttons.push(json!({ "label": "Get Glint", "url": GET_GLINT }));
    }
    if !buttons.is_empty() {
        a["buttons"] = json!(buttons);
    }
    a
}

#[cfg(windows)]
async fn open_pipe(i: u8) -> Option<tokio::net::windows::named_pipe::NamedPipeClient> {
    use tokio::net::windows::named_pipe::ClientOptions;
    ClientOptions::new().open(format!(r"\\?\pipe\discord-ipc-{i}")).ok()
}

#[cfg(unix)]
async fn open_pipe(i: u8) -> Option<tokio::net::UnixStream> {
    let roots: Vec<std::path::PathBuf> = ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"]
        .iter()
        .filter_map(std::env::var_os)
        .map(std::path::PathBuf::from)
        .chain([std::path::PathBuf::from("/tmp")])
        .collect();
    for root in &roots {
        for sub in ["", "app/com.discordapp.Discord", "app/com.discordapp.DiscordCanary", "snap.discord", ".flatpak/dev.vencord.Vesktop/xdg-run"] {
            if let Ok(s) = tokio::net::UnixStream::connect(root.join(sub).join(format!("discord-ipc-{i}"))).await {
                return Some(s);
            }
        }
    }
    None
}

pub fn start(app: AppHandle) {
    for index in 0..10 {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let mut state = PRESENCE.subscribe();
            loop {
                if state.wait_for(|s| s.enabled).await.is_err() {
                    return;
                }
                let generation = state.borrow().generation;
                if let Some(pipe) = open_pipe(index).await {
                    let _ = session(&app, index, generation, pipe, &mut state).await;
                    PRESENCE.send_if_modified(|s| s.clients.remove(&index).is_some());
                }
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_secs(8)) => {}
                    _ = state.wait_for(|s| !s.enabled || s.generation != generation) => {}
                }
            }
        });
    }
}

async fn read_frame(reader: &mut (impl tokio::io::AsyncRead + Unpin)) -> std::io::Result<(u32, Value)> {
    let op = reader.read_u32_le().await?;
    let size = reader.read_u32_le().await? as usize;
    if size > 1_048_576 || op == 2 {
        return Err(std::io::ErrorKind::InvalidData.into());
    }
    let mut body = vec![0; size];
    reader.read_exact(&mut body).await?;
    Ok((op, serde_json::from_slice(&body)?))
}

async fn session(
    app: &AppHandle,
    index: u8,
    generation: u64,
    pipe: impl tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin,
    state: &mut watch::Receiver<Presence>,
) -> std::io::Result<()> {
    use tokio::time::{sleep_until, timeout, Instant};
    let (mut reader, mut writer) = tokio::io::split(pipe);
    writer.write_all(&frame(0, &json!({ "v": 1, "client_id": APP_ID }))).await?;
    let (_, ready) = timeout(Duration::from_secs(5), read_frame(&mut reader)).await??;
    if ready["evt"] != "READY" || !PRESENCE.send_if_modified(|s| s.identify(index, generation, &ready["data"]["user"])) {
        return Ok(());
    }
    writer.write_all(&subscription("SUBSCRIBE", "CURRENT_USER_UPDATE")).await?;
    let mut pushed = false;
    let mut pending = true;
    let mut due = Instant::now() + Duration::from_millis(300);
    let mut next_push = due;
    let mut subscribed = false;
    loop {
        let incoming = read_frame(&mut reader);
        tokio::pin!(incoming);
        let (op, event) = loop {
            let (selected, close, visible) = {
                let s = state.borrow();
                (s.selected(index), !s.enabled || s.generation != generation, s.song.as_ref().is_some_and(|(song, _)| shown(song)))
            };
            if close || !selected || !visible {
                if pushed {
                    writer.write_all(&activity_frame(None)).await?;
                    pushed = false;
                }
                if close {
                    return Ok(());
                }
                pending = false;
            }
            if selected != subscribed {
                for evt in ["ACTIVITY_JOIN", "ACTIVITY_JOIN_REQUEST"] {
                    writer.write_all(&subscription(if selected { "SUBSCRIBE" } else { "UNSUBSCRIBE" }, evt)).await?;
                }
                subscribed = selected;
            }
            tokio::select! {
                message = &mut incoming => break message?,
                changed = state.changed() => {
                    if changed.is_err() { return Ok(()); }
                    pending = true;
                    due = next_push;
                }
                _ = sleep_until(due), if pending => {
                    let current = state.borrow().activity(index);
                    if current.is_some() {
                        writer.write_all(&activity_frame(current)).await?;
                        pushed = true;
                        next_push = Instant::now() + Duration::from_secs(4);
                    }
                    pending = false;
                }
            }
        };
        if op == 3 {
            writer.write_all(&frame(4, &event)).await?;
            continue;
        }
        if event["cmd"] == "DISPATCH" && event["evt"] == "CURRENT_USER_UPDATE" {
            PRESENCE.send_if_modified(|s| s.identify(index, generation, &event["data"]));
            continue;
        }
        if !state.borrow().selected(index) {
            continue;
        }
        match event["evt"].as_str() {
            Some("ACTIVITY_JOIN") => {
                if let Some(secret) = event["data"]["secret"].as_str() {
                    let mut parts = secret.split('|');
                    if let (Some(id), Some(t), Some(at)) = (parts.next(), parts.next(), parts.next()) {
                        if crate::playback::is_playable_id(id) {
                            let now = chrono::Utc::now().timestamp_millis() as f64;
                            let position = t.parse::<f64>().unwrap_or(0.0) + ((now - at.parse::<f64>().unwrap_or(now)) / 1000.0).max(0.0);
                            let _ = app.emit("glint:open", json!({ "id": id, "position": position, "along": true }));
                        }
                    }
                }
            }
            Some("ACTIVITY_JOIN_REQUEST") => {
                if let Some(user) = event["data"]["user"]["id"].as_str() {
                    writer
                        .write_all(&frame(
                            1,
                            &json!({ "cmd": "SEND_ACTIVITY_JOIN_INVITE", "args": { "user_id": user }, "nonce": uuid::Uuid::new_v4().to_string() }),
                        ))
                        .await?;
                }
            }
            _ => {}
        }
    }
}

fn subscription(cmd: &str, evt: &str) -> Vec<u8> {
    frame(1, &json!({ "cmd": cmd, "evt": evt, "nonce": uuid::Uuid::new_v4().to_string() }))
}

fn activity_frame(activity: Option<Value>) -> Vec<u8> {
    frame(1, &json!({ "cmd": "SET_ACTIVITY", "args": { "pid": std::process::id(), "activity": activity }, "nonce": uuid::Uuid::new_v4().to_string() }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switching_accounts_does_not_transfer_an_explicit_selection() {
        let mut state = Presence { enabled: true, selection: Some(vec!["1".into()]), ..Default::default() };
        let user = json!({"id": "1", "username": "first"});
        assert!(state.identify(0, 0, &user));
        assert!(state.selected(0));
        assert!(state.identify(0, 0, &json!({"id":"2", "username":"second"})));
        assert!(!state.selected(0));
        assert_eq!(state.status().accounts[0].user, "second");
        state.generation += 1;
        assert!(!state.identify(0, 0, &user));
        assert!(!state.selected(0));
    }

    #[test]
    fn activity_only_reaches_selected_accounts() {
        let mut state = Presence { enabled: true, ..Default::default() };
        let song = serde_json::from_value(json!({"title":"Test song","artist":"Artist","playing":true,"duration":185,"position":14})).unwrap();
        state.song = Some((song, tokio::time::Instant::now()));
        state.clients.insert(0, ("1".into(), "first".into()));
        state.clients.insert(1, ("2".into(), "second".into()));
        state.clients.insert(2, ("2".into(), "duplicate".into()));
        assert_eq!(state.status().accounts.len(), 2);
        assert!(state.selected(0) && !state.selected(1));
        state.selection = Some(vec!["1".into(), "2".into()]);
        assert!(state.selected(0) && state.selected(1) && !state.selected(2));
        assert_eq!(state.activity(0).unwrap()["details"], "Test song");
        assert_eq!(state.activity(1).unwrap()["details"], "Test song");
        assert!(state.activity(2).is_none());
        state.selection = Some(vec!["2".into()]);
        assert_eq!(state.status().id.as_deref(), Some("2"));
        assert!(!state.selected(0));
        state.clients.remove(&1);
        assert!(state.selected(2));
        state.clients.insert(2, ("3".into(), "new".into()));
        assert!(!state.selected(2));
        state.selection = Some(vec![]);
        assert!(state.status().id.is_none());
        state.enabled = false;
        assert!(state.activity(0).is_none() && state.activity(2).is_none());
        assert!(state.status().accounts.is_empty());
    }
}
