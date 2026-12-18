use crate::error::{Error, Result};
use crate::sources::import::{self, Imported};
use crate::sources::{self, RemotePage, RemoteTrack, Scope, SearchAnswer};
use crate::{cache, discord, library, playback, store, taskbar, youtube};
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

fn clip(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

#[tauri::command]
pub fn store_load() -> HashMap<String, String> {
    store::load()
}

#[tauri::command]
pub fn store_set(key: String, value: String) {
    store::set(&key, value);
}

#[tauri::command]
pub fn store_remove(key: String) {
    store::remove(&key);
}

#[tauri::command]
pub async fn library_import(app: AppHandle, mode: String) -> Result<serde_json::Value> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let dialog = app.dialog().file();
    match mode.as_str() {
        #[cfg(desktop)]
        "folder" => dialog.set_title("Add a music folder").pick_folders(move |p| {
            let _ = tx.send(p.unwrap_or_default());
        }),
        _ => dialog.set_title("Add music or videos").add_filter("Music and videos", &library::MEDIA_EXT).pick_files(move |p| {
            let _ = tx.send(p.unwrap_or_default());
        }),
    }
    let picked: Vec<PathBuf> = rx.await.unwrap_or_default().into_iter().filter_map(|p| p.into_path().ok()).collect();
    import_paths(app, picked).await
}

#[tauri::command]
pub async fn library_import_paths(app: AppHandle, paths: Vec<PathBuf>) -> Result<serde_json::Value> {
    import_paths(app, paths).await
}

async fn import_paths(app: AppHandle, paths: Vec<PathBuf>) -> Result<serde_json::Value> {
    let tracks = tauri::async_runtime::spawn_blocking(move || library::import(&app, &paths)).await.map_err(|e| Error::msg(e.to_string()))??;
    Ok(serde_json::to_value(tracks)?)
}

#[tauri::command]
pub fn library_remove(ids: Vec<String>) -> Result<()> {
    library::remove(&ids)
}

#[tauri::command]
pub fn library_lyrics(id: String) -> Option<String> {
    library::local_lyrics(&id)
}

#[tauri::command]
pub fn images_save(data_url: String) -> Result<String> {
    library::save_image(&data_url)
}

#[tauri::command]
pub async fn sources_search(app: AppHandle, query: String, source: Option<Scope>) -> Result<SearchAnswer> {
    sources::smart_search(&app, &clip(&query, 300), source.unwrap_or_default()).await
}

#[tauri::command]
pub async fn sources_page(id: String) -> Result<RemotePage> {
    sources::page(&id).await
}

#[tauri::command]
pub async fn sources_radio(id: String) -> Result<Vec<RemoteTrack>> {
    sources::radio(&id, 25).await
}

#[tauri::command]
pub async fn sources_track(id: String) -> Result<RemoteTrack> {
    sources::track(&id).await
}

#[tauri::command]
pub async fn sources_song_version(title: String, artist: String, length: f64, not: String) -> Option<String> {
    sources::song_version(&clip(&title, 200), &clip(&artist, 200), length, &not).await
}

#[tauri::command]
pub async fn import_link(app: AppHandle, input: String) -> Result<Imported> {
    import::import(&app, &clip(&input, 2_000_000)).await
}

#[tauri::command]
pub async fn import_clipboard(app: AppHandle) -> Result<Imported> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    let copied = app.clipboard().read_text().unwrap_or_default();
    if copied.trim().is_empty() {
        return Err(Error::msg("Your clipboard is empty. Copy the songs in Spotify first."));
    }
    import::import(&app, &copied).await
}

#[tauri::command]
pub async fn import_file(app: AppHandle) -> Result<Option<Imported>> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let mut dialog = app.dialog().file().set_title("Import songs").add_filter("Song lists", &["json", "csv", "txt"]);
    if let Some(downloads) = dirs_downloads() {
        dialog = dialog.set_directory(downloads);
    }
    dialog.pick_file(move |p| {
        let _ = tx.send(p);
    });
    let Some(path) = rx.await.ok().flatten().and_then(|p| p.into_path().ok()) else { return Ok(None) };
    import::import_file(&app, &path).await.map(Some)
}

fn dirs_downloads() -> Option<PathBuf> {
    Some(crate::paths::home().join("Downloads")).filter(|p| p.is_dir())
}

#[tauri::command]
pub fn sources_why(id: String) -> Option<String> {
    playback::why(&id)
}

#[tauri::command]
pub fn sources_warm(id: String, query: Option<String>) {
    playback::prepare(&id, query.as_deref().and_then(playback::Metadata::from_query), false);
}

#[tauri::command]
pub fn sources_prefetch(id: String, query: Option<String>) {
    playback::prepare(&id, query.as_deref().and_then(playback::Metadata::from_query), true);
}

#[tauri::command]
pub async fn lyrics_genius(app: AppHandle, title: String, artist: String) -> Option<String> {
    sources::lyrics::words(&app, &clip(&title, 200), &clip(&artist, 200)).await.unwrap_or_else(|e| {
        log::warn!("genius lyrics: {e}");
        None
    })
}

#[tauri::command]
pub fn cache_stats() -> cache::Stats {
    cache::stats()
}

#[tauri::command]
pub fn cache_set(patch: cache::SettingsPatch) -> Result<()> {
    cache::set_settings(patch)
}

#[tauri::command]
pub fn cache_clear(downloads_too: bool) {
    cache::clear(downloads_too);
    let _ = std::fs::remove_dir_all(crate::paths::data("cache").join("artwork"));
}

#[tauri::command]
pub fn cache_open(app: AppHandle) -> Result<()> {
    app.opener().open_path(cache::folder().to_string_lossy(), None::<&str>).map_err(|e| Error::msg(e.to_string()))
}

#[tauri::command]
pub fn cache_remove(id: String) -> bool {
    cache::remove(&id)
}

#[tauri::command]
pub fn cache_has(ids: Vec<String>) -> Vec<String> {
    cache::cached(&ids)
}

#[tauri::command]
pub fn hotkeys_set(app: AppHandle, on: bool) {
    #[cfg(desktop)]
    crate::hotkeys::set(&app, on);
    #[cfg(mobile)]
    let _ = (app, on);
}

#[tauri::command]
pub fn cache_offline(ids: Vec<String>) {
    playback::download_offline(ids.into_iter().take(10_000).collect());
}

#[derive(Serialize)]
pub struct AppInfo {
    version: String,
    build: u64,
    runtime: String,
    webview: String,
    data: String,
}

#[tauri::command]
pub fn app_info(app: AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        build: crate::updater::build(),
        runtime: format!("Tauri {}", tauri::VERSION),
        webview: tauri::webview_version().unwrap_or_default(),
        data: crate::paths::data_dir().to_string_lossy().into_owned(),
    }
}

#[tauri::command]
pub fn app_open_data(app: AppHandle) -> Result<()> {
    app.opener().open_path(crate::paths::data_dir().to_string_lossy(), None::<&str>).map_err(|e| Error::msg(e.to_string()))
}

#[tauri::command]
pub fn app_ready(window: WebviewWindow) {
    let _ = window.show();
    let _ = window.set_focus();
    taskbar::mark_shown(&window);
}

#[derive(Serialize)]
pub struct Autostart {
    on: bool,
    available: bool,
}

#[cfg(mobile)]
#[tauri::command]
pub fn app_autostart(_on: Option<bool>) -> Autostart {
    Autostart { on: false, available: false }
}

#[cfg(desktop)]
#[tauri::command]
pub fn app_autostart(app: AppHandle, on: Option<bool>) -> Autostart {
    use tauri_plugin_autostart::ManagerExt;
    let available = !cfg!(debug_assertions) && !crate::paths::PREVIEW;
    if available {
        let launcher = app.autolaunch();
        match on {
            Some(true) => {
                let _ = launcher.enable();
            }
            Some(false) => {
                let _ = launcher.disable();
            }
            None => {}
        }
        return Autostart { on: launcher.is_enabled().unwrap_or(false), available };
    }
    Autostart { on: false, available }
}

#[tauri::command]
pub async fn fetch_data_url(url: String) -> Result<String> {
    use base64::Engine;
    let (bytes, mime) = if let Some(rest) = url.strip_prefix("glint-media://") {
        let m = crate::media::handle(rest, None).await;
        if m.status != 200 {
            return Err(Error::not_found("Picture"));
        }
        (m.body, m.mime)
    } else if url.starts_with("https://") {
        let res = crate::http::client().get(&url).send().await?.error_for_status()?;
        let mime = res.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("image/jpeg").to_owned();
        (res.bytes().await?.to_vec(), mime)
    } else {
        return Err(Error::msg("unsupported picture"));
    };
    if bytes.len() > 12 * 1024 * 1024 || !mime.starts_with("image/") {
        return Err(Error::msg("not a picture"));
    }
    Ok(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[tauri::command]
pub async fn export_save_png(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<Option<String>> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err(Error::msg("no picture")) };
    let name = request
        .headers()
        .get("x-glint-name")
        .and_then(|v| v.to_str().ok())
        .map(|n| percent_encoding::percent_decode_str(n).decode_utf8_lossy().into_owned())
        .unwrap_or_else(|| "Glint".into());
    let safe: String = name.chars().map(|c| if "\\/:*?\"<>|".contains(c) { ' ' } else { c }).collect::<String>().trim().chars().take(80).collect();
    let pictures = app.path().picture_dir().unwrap_or_default();
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("Export image")
        .set_directory(pictures)
        .set_file_name(format!("{}.png", if safe.is_empty() { "Glint".into() } else { safe }))
        .add_filter("PNG image", &["png"])
        .save_file(move |p| {
            let _ = tx.send(p);
        });
    let Some(path) = rx.await.ok().flatten().and_then(|p| p.into_path().ok()) else { return Ok(None) };
    std::fs::write(&path, bytes)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn youtube_quality(saver: bool) {
    playback::set_saver(saver);
}

#[tauri::command]
pub fn discord_set_song(song: Option<discord::Song>) {
    discord::set_song(song);
}

#[tauri::command]
pub fn discord_set_enabled(on: bool, accounts: Option<Vec<String>>, reconnect: Option<bool>) {
    discord::set_enabled(on, accounts, reconnect.unwrap_or(false));
}

#[tauri::command]
pub fn discord_status() -> discord::Status {
    discord::status()
}

#[tauri::command]
pub fn youtube_status() -> youtube::auth::Status {
    youtube::auth::status()
}

#[tauri::command]
pub async fn youtube_sign_in() -> Result<youtube::auth::Code> {
    youtube::auth::start().await
}

#[tauri::command]
pub fn youtube_cancel() {
    youtube::auth::cancel();
}

#[tauri::command]
pub fn youtube_sign_out() {
    youtube::auth::sign_out();
}

#[tauri::command]
pub fn thumbar_icons(window: WebviewWindow, icons: HashMap<String, String>) {
    taskbar::set_icons(&window, icons);
}

#[tauri::command]
pub fn thumbar_state(window: WebviewWindow, state: taskbar::State) {
    taskbar::set_state(&window, state);
}

#[tauri::command]
pub async fn yt_interpreter(url: String) -> Result<String> {
    let parsed = url::Url::parse(&url).map_err(|_| Error::msg("bad url"))?;
    if parsed.scheme() != "https" || !matches!(parsed.host_str(), Some("www.google.com" | "www.gstatic.com")) {
        return Err(Error::msg("interpreter host not allowed"));
    }
    let res = crate::http::client().get(parsed).timeout(std::time::Duration::from_secs(20)).send().await?.error_for_status()?;
    Ok(res.text().await?)
}
