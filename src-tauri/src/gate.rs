use crate::error::{Error, Result};
use crate::http::client;
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{json, Value};
use std::sync::LazyLock;
use tauri::{AppHandle, Emitter};
use tauri_plugin_opener::OpenerExt;

pub const INVITE: &str = "useglint";
const API: &str = "https://discord.com/api/v10";

#[derive(Default)]
struct Login {
    pending: bool,
    token: Option<String>,
}

static LOGIN: LazyLock<Mutex<Login>> = LazyLock::new(Default::default);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GateStatus {
    verified: bool,
    authorized: bool,
    user: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    token: Option<String>,
}

fn file() -> std::path::PathBuf {
    crate::paths::data_dir().join("discord-gate.json")
}

fn saved() -> Option<String> {
    let v: Value = serde_json::from_str(&std::fs::read_to_string(file()).ok()?).ok()?;
    v["name"].as_str().or_else(|| v["user"].as_str()).map(str::to_owned)
}

fn clear_saved() -> Result<()> {
    match std::fs::remove_file(file()) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

const REDIRECT: &str = "https://useglint.lol/discord";

async fn guild_id() -> Result<String> {
    let v: Value = client().get(format!("{API}/invites/{INVITE}")).send().await?.error_for_status()?.json().await?;
    v["guild"]["id"].as_str().map(str::to_owned).ok_or_else(|| Error::msg("The Glint Discord invite isn't valid right now."))
}

async fn bearer(path: &str, token: &str) -> Result<Value> {
    Ok(client().get(format!("{API}{path}")).bearer_auth(token).send().await?.error_for_status()?.json().await?)
}

async fn verify(token: &str) -> Result<GateStatus> {
    let (me, guilds, guild) = tokio::join!(bearer("/users/@me", token), bearer("/users/@me/guilds", token), guild_id());
    let me = me?;
    let user = me["global_name"].as_str().or_else(|| me["username"].as_str()).map(str::to_owned);
    let guild = guild?;
    let member = guilds?.as_array().is_some_and(|list| list.iter().any(|g| g["id"].as_str() == Some(guild.as_str())));
    let active = LOGIN.lock();
    if active.token.as_deref() != Some(token) {
        return Err(Error::msg("Discord account changed."));
    }
    if member {
        std::fs::write(file(), json!({ "user": me["id"], "name": user }).to_string())?;
    } else {
        clear_saved()?;
    }
    Ok(GateStatus { verified: member, authorized: true, user, token: Some(token.to_owned()) })
}

#[tauri::command]
pub fn gate_status() -> GateStatus {
    let active = LOGIN.lock();
    let user = saved();
    GateStatus { verified: user.is_some(), authorized: active.token.is_some(), user, token: None }
}

#[tauri::command]
pub fn gate_logout(app: AppHandle) -> Result<()> {
    let mut active = LOGIN.lock();
    clear_saved()?;
    *active = Login::default();
    drop(active);
    crate::discord::set_enabled(false, Some(vec![]), false);
    let _ = app.emit("gate:status", gate_status());
    Ok(())
}

#[tauri::command]
pub async fn gate_check() -> Result<GateStatus> {
    let token = LOGIN.lock().token.clone();
    let Some(token) = token else { return Ok(gate_status()) };
    verify(&token).await
}

pub fn receive(app: &AppHandle, token: String) {
    if token.is_empty() || token.len() > 200 {
        return;
    }
    {
        let mut active = LOGIN.lock();
        if !std::mem::take(&mut active.pending) {
            return;
        }
        active.token = Some(token.clone());
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let status = verify(&token).await.unwrap_or(GateStatus { verified: false, authorized: true, user: None, token: None });
        if LOGIN.lock().token.as_deref() == Some(&token) {
            let _ = app.emit("gate:status", status);
        }
    });
}

#[tauri::command]
pub fn gate_start(app: AppHandle) -> Result<()> {
    let url = url::Url::parse_with_params(
        "https://discord.com/oauth2/authorize",
        &[
            ("client_id", crate::discord::APP_ID),
            ("response_type", "token"),
            ("redirect_uri", REDIRECT),
            ("scope", "identify guilds guilds.members.read"),
            ("prompt", "consent"),
        ],
    )
    .map_err(|e| Error::msg(e.to_string()))?;
    LOGIN.lock().pending = true;
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| {
        LOGIN.lock().pending = false;
        Error::msg(e.to_string())
    })
}

#[tauri::command]
pub fn gate_invite(app: AppHandle) -> Result<()> {
    app.opener().open_url(format!("https://discord.gg/{INVITE}"), None::<&str>).map_err(|e| Error::msg(e.to_string()))
}
