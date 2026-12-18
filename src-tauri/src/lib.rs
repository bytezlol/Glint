mod commands;
mod discord;
mod gate;
#[cfg(desktop)]
mod hotkeys;
mod library;
mod live;
mod media;
mod share;
mod sources;
mod taskbar;
mod updater;
mod web;
mod youtube;

use glint_core::{cache, error, http, json, paths, playback, store};
use serde_json::json;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_deep_link::DeepLinkExt;

fn open_link(app: &AppHandle, link: &str) {
    let Ok(url) = url::Url::parse(link) else { return };
    let id = percent_encoding::percent_decode_str(url.path().trim_start_matches('/')).decode_utf8_lossy().into_owned();
    let query: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
    match url.host_str() {
        Some("share") => share::open(app, &id, query.get("play").is_some_and(|p| p == "1")),
        Some("discord") => gate::receive(app, query.get("t").cloned().unwrap_or_default()),
        Some("play") if playback::is_playable_id(&id) => {
            let t: f64 = query.get("t").and_then(|t| t.parse().ok()).unwrap_or(0.0);
            let at: f64 = query.get("at").and_then(|t| t.parse().ok()).unwrap_or(0.0);
            let now = chrono::Utc::now().timestamp_millis() as f64;
            let position = if at > 0.0 { t + ((now - at) / 1000.0).max(0.0) } else { t };
            let _ = app.emit("glint:open", json!({ "id": id, "position": position, "along": at > 0.0 }));
        }
        _ => {}
    }
}

fn open_args(app: &AppHandle, args: &[String]) {
    for link in args.iter().filter(|a| a.starts_with("glint://")) {
        open_link(app, link);
    }
    let paths: Vec<PathBuf> = args
        .iter()
        .skip(1)
        .filter(|a| !a.starts_with('-') && !a.starts_with("glint://"))
        .map(PathBuf::from)
        .filter(|p| p.is_absolute() && p.exists())
        .collect();
    if paths.is_empty() {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Ok(tracks) = library::import(&app, &paths) {
            let _ = app.emit("library:imported", tracks);
        }
    });
}

#[cfg(desktop)]
fn desktop_plugins(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            open_args(app, &args);
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        )
        .plugin(hotkeys::plugin())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--autostart"])))
}

#[cfg(mobile)]
fn desktop_plugins(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("glint_lib=info")).init();

    desktop_plugins(tauri::Builder::default())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .register_asynchronous_uri_scheme_protocol("glint-media", |_ctx, request, responder| media::protocol(request, responder))
        .register_uri_scheme_protocol("glint-video", |_, _| {
            tauri::http::Response::builder().header("content-type", "text/html; charset=utf-8").body(include_bytes!("video.html").to_vec()).unwrap()
        })
        .setup(|app| {
            let handle = app.handle().clone();
            #[cfg(not(debug_assertions))]
            if !paths::PREVIEW {
                let _ = app.deep_link().register_all();
            }
            {
                let h = handle.clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        open_link(&h, url.as_str());
                    }
                });
            }
            discord::start(handle.clone());
            #[cfg(desktop)]
            hotkeys::fit_main(&handle);
            youtube::tv::init(handle.clone());
            {
                let h = handle.clone();
                glint_core::host::on_emit(move |event, payload| {
                    let _ = h.emit(event, payload);
                });
            }
            tauri::async_runtime::spawn(youtube::auth::restore());

            let args: Vec<String> = std::env::args().collect();
            let h = handle.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(2)).await;
                open_args(&h, &args);
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Focused(true)) {
                if let Some(w) = window.app_handle().get_webview_window("main") {
                    taskbar::apply(&w);
                }
            }
            #[cfg(desktop)]
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }) {
                hotkeys::fit_main(window.app_handle());
            }
            if let tauri::WindowEvent::Destroyed = event {
                if window.label() == "main" {
                    store::flush();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::store_load,
            commands::store_set,
            commands::store_remove,
            commands::library_import,
            commands::library_import_paths,
            commands::library_remove,
            commands::library_lyrics,
            commands::images_save,
            commands::sources_search,
            commands::sources_page,
            commands::sources_radio,
            commands::sources_track,
            commands::sources_song_version,
            commands::sources_why,
            commands::import_link,
            commands::import_clipboard,
            commands::import_file,
            commands::sources_warm,
            commands::sources_prefetch,
            commands::lyrics_genius,
            commands::cache_stats,
            commands::cache_set,
            commands::cache_clear,
            commands::cache_open,
            commands::cache_offline,
            commands::cache_remove,
            commands::cache_has,
            commands::hotkeys_set,
            commands::app_info,
            commands::app_open_data,
            commands::app_ready,
            commands::app_autostart,
            commands::fetch_data_url,
            commands::export_save_png,
            commands::discord_set_song,
            commands::discord_set_enabled,
            commands::discord_status,
            commands::youtube_status,
            commands::youtube_sign_in,
            commands::youtube_cancel,
            commands::youtube_sign_out,
            commands::youtube_quality,
            commands::thumbar_icons,
            commands::thumbar_state,
            gate::gate_status,
            gate::gate_check,
            gate::gate_start,
            gate::gate_logout,
            gate::gate_invite,
            updater::update_check,
            updater::update_install,
            commands::yt_interpreter,
            web::web_reply,
            web::web_reply_bytes,
            live::ui_apply,
        ])
        .run(live::wrap(tauri::generate_context!()))
        .expect("error while running Glint");
}
