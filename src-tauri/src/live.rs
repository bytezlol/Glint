use parking_lot::RwLock;
use std::borrow::Cow;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

use base64::Engine;
use serde::Deserialize;
use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{App, Assets, Context, Manager, Runtime};

use crate::error::{Error, Result};
use crate::http::client;

const FEED: &str = "https://github.com/bytezlol/Glint/releases/download/live-ui";
const BUILD: Option<&str> = option_env!("GLINT_BUILD");
const NATIVE: Option<&str> = option_env!("GLINT_NATIVE");

static ACTIVE: RwLock<Option<PathBuf>> = RwLock::new(None);
static READY: RwLock<Option<PathBuf>> = RwLock::new(None);

#[derive(Deserialize)]
struct Release {
    build: String,
    native: String,
}

#[derive(Deserialize)]
struct Bundle {
    build: String,
    files: HashMap<String, String>,
}

struct Empty;

impl<R: Runtime> Assets<R> for Empty {
    fn get(&self, _: &AssetKey) -> Option<Cow<'_, [u8]>> {
        None
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }

    fn csp_hashes(&self, _: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}

struct Live<R: Runtime>(Box<dyn Assets<R>>);

impl<R: Runtime> Assets<R> for Live<R> {
    fn setup(&self, app: &App<R>) {
        self.0.setup(app);
        let (Some(native), Ok(data)) = (NATIVE, app.path().app_data_dir()) else { return };
        let root = data.join("ui");
        let current = installed(&root, native);
        if let Some((_, dir)) = &current {
            *ACTIVE.write() = Some(dir.clone());
        }
        let build = current.map(|(build, _)| build).or(BUILD.map(str::to_owned)).unwrap_or_default();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_secs(4)).await;
            match update(&root, native, &build).await {
                Ok(Some(dir)) => {
                    *READY.write() = Some(dir);
                    glint_core::host::emit("ui-updated", ());
                }
                Ok(None) => {}
                Err(e) => log::warn!("live ui: {e}"),
            }
        });
    }

    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        let active = ACTIVE.read().clone();
        active.and_then(|dir| read(&dir, key.as_ref())).map(Cow::Owned).or_else(|| self.0.get(key))
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.0.iter()
    }

    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.0.csp_hashes(html_path)
    }
}

#[tauri::command]
pub fn ui_apply() -> bool {
    let Some(dir) = READY.write().take() else { return false };
    *ACTIVE.write() = Some(dir);
    true
}

pub fn wrap<R: Runtime>(mut context: Context<R>) -> Context<R> {
    let embedded = context.set_assets(Box::new(Empty));
    context.set_assets(Box::new(Live(embedded)));
    context
}

fn read(dir: &Path, key: &str) -> Option<Vec<u8>> {
    let rel = key.trim_start_matches('/');
    if rel.is_empty() || rel.split('/').any(|part| part == ".." || part.is_empty()) {
        return None;
    }
    std::fs::read(dir.join(rel)).ok()
}

fn installed(root: &Path, native: &str) -> Option<(String, PathBuf)> {
    let text = std::fs::read_to_string(root.join("active")).ok()?;
    let (build, built_for) = text.trim().split_once(' ')?;
    let dir = root.join(build);
    (built_for == native && dir.join("index.html").is_file()).then(|| (build.to_owned(), dir))
}

async fn update(root: &Path, native: &str, current: &str) -> Result<Option<PathBuf>> {
    let release: Release = client().get(format!("{FEED}/live.json")).timeout(Duration::from_secs(15)).send().await?.error_for_status()?.json().await?;
    if release.native != native || release.build == current || !release.build.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(None);
    }
    let bundle: Bundle = client().get(format!("{FEED}/ui.json")).timeout(Duration::from_secs(120)).send().await?.error_for_status()?.json().await?;
    if bundle.build != release.build {
        return Ok(None);
    }
    let staging = root.join(format!("{}.part", bundle.build));
    let _ = std::fs::remove_dir_all(&staging);
    for (path, body) in &bundle.files {
        let rel = path.trim_start_matches('/');
        if rel.is_empty() || rel.split('/').any(|part| part == ".." || part.is_empty()) {
            return Err(Error::msg(format!("bad path {path}")));
        }
        let bytes = base64::engine::general_purpose::STANDARD.decode(body).map_err(|e| Error::msg(e.to_string()))?;
        let target = staging.join(rel);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(target, bytes)?;
    }
    if !staging.join("index.html").is_file() {
        return Err(Error::msg("bundle has no index.html"));
    }
    let dir = root.join(&bundle.build);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::rename(&staging, &dir)?;
    std::fs::write(root.join("active"), format!("{} {native}", bundle.build))?;
    for entry in std::fs::read_dir(root)?.flatten() {
        let path = entry.path();
        if path.is_dir() && path != dir && ACTIVE.read().as_ref() != Some(&path) {
            let _ = std::fs::remove_dir_all(path);
        }
    }
    Ok(Some(dir))
}
