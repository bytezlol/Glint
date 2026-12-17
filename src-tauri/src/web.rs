use crate::error::{Error, Result};
use parking_lot::Mutex;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::LazyLock;
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::sync::{oneshot, Mutex as AsyncMutex};

pub enum Reply {
    Text(String),
    Bytes(Vec<u8>),
}

static NEXT: AtomicU64 = AtomicU64::new(1);
static PENDING: LazyLock<Mutex<HashMap<u64, oneshot::Sender<Result<Reply>>>>> = LazyLock::new(Default::default);
static OPENING: LazyLock<AsyncMutex<()>> = LazyLock::new(Default::default);
static IDLE: LazyLock<Mutex<HashMap<String, tauri::async_runtime::JoinHandle<()>>>> = LazyLock::new(Default::default);

pub struct Page {
    pub label: &'static str,
    pub url: &'static str,
    pub user_agent: Option<&'static str>,

    pub script: Option<&'static str>,
}

async fn open(app: &AppHandle, page: &Page) -> Result<WebviewWindow> {
    let _guard = OPENING.lock().await;
    if let Some(w) = app.get_webview_window(page.label) {
        return Ok(w);
    }
    let (tx, rx) = oneshot::channel::<()>();
    let tx = Mutex::new(Some(tx));
    let url = page.url.parse().map_err(|_| Error::msg("bad helper page url"))?;
    let mut builder = WebviewWindowBuilder::new(app, page.label, WebviewUrl::External(url))
        .visible(false)
        .inner_size(320.0, 240.0)
        .on_navigation(|url| {
            if url.path().starts_with("/__glint") {
                let why = url.query().map(|q| percent_encoding::percent_decode_str(q).decode_utf8_lossy().into_owned()).unwrap_or_default();
                log::warn!("helper page: {why}");
                return false;
            }
            true
        })
        .on_page_load(move |_, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                if let Some(tx) = tx.lock().take() {
                    let _ = tx.send(());
                }
            }
        });
    #[cfg(desktop)]
    {
        builder = builder.skip_taskbar(true).focused(false);
    }
    if let Some(ua) = page.user_agent {
        builder = builder.user_agent(ua);
    }
    if let Some(script) = page.script {
        builder = builder.initialization_script(script);
    }
    let window = builder.build().map_err(|e| Error::msg(e.to_string()))?;
    tokio::time::timeout(Duration::from_secs(20), rx).await.map_err(|_| Error::msg(format!("{} helper page did not load", page.label)))?.ok();
    Ok(window)
}

fn schedule_close(app: &AppHandle, label: &'static str) {
    let app = app.clone();
    let task = tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(300)).await;
        if PENDING.lock().is_empty() {
            if let Some(w) = app.get_webview_window(label) {
                let _ = w.destroy();
            }
        }
    });
    if let Some(old) = IDLE.lock().insert(label.to_owned(), task) {
        old.abort();
    }
}

struct PendingReply<'a> {
    id: u64,
    app: &'a AppHandle,
    label: &'static str,
}

impl Drop for PendingReply<'_> {
    fn drop(&mut self) {
        PENDING.lock().remove(&self.id);
        schedule_close(self.app, self.label);
    }
}

pub async fn run(app: &AppHandle, page: &Page, expression: &str, timeout: Duration) -> Result<Reply> {
    if cfg!(mobile) {
        return Err(Error::msg("helper pages need a desktop window"));
    }
    let window = open(app, page).await?;
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = oneshot::channel();
    PENDING.lock().insert(id, tx);
    let _pending = PendingReply { id, app, label: page.label };
    let script = format!(
        r#"(async () => {{
  const report = (why) => {{ location.href = "/__glint?" + encodeURIComponent(why); }};
  if (!window.__TAURI_INTERNALS__) return report("no bridge in page");
  const reply = (args) => window.__TAURI_INTERNALS__.invoke("web_reply", args).catch((e) => report("reply failed: " + e));
  try {{
    const value = await ({expression});
    if (value instanceof Uint8Array || value instanceof ArrayBuffer) {{
      await window.__TAURI_INTERNALS__.invoke("web_reply_bytes", value, {{ headers: {{ "x-glint-id": "{id}" }} }});
    }} else {{
      await reply({{ id: {id}, ok: true, text: String(value) }});
    }}
  }} catch (e) {{
    await reply({{ id: {id}, ok: false, text: String(e && e.message || e) }});
  }}
}})();"#
    );
    window.eval(&script).map_err(|e| Error::msg(e.to_string()))?;
    match tokio::time::timeout(timeout, rx).await {
        Ok(Ok(result)) => result,
        Ok(Err(_)) => Err(Error::msg("helper page closed")),
        Err(_) => Err(Error::msg(format!("{} helper page timed out", page.label))),
    }
}

#[tauri::command]
pub fn web_reply(id: u64, ok: bool, text: String) {
    if let Some(tx) = PENDING.lock().remove(&id) {
        let _ = tx.send(if ok { Ok(Reply::Text(text)) } else { Err(Error::msg(text)) });
    }
}

#[tauri::command]
pub fn web_reply_bytes(request: tauri::ipc::Request<'_>) -> Result<()> {
    let id: u64 =
        request.headers().get("x-glint-id").and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok()).ok_or_else(|| Error::msg("reply without id"))?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(Error::msg("reply without bytes"));
    };
    if let Some(tx) = PENDING.lock().remove(&id) {
        let _ = tx.send(Ok(Reply::Bytes(bytes.clone())));
    }
    Ok(())
}

impl Reply {
    pub fn text(self) -> Result<String> {
        match self {
            Reply::Text(t) => Ok(t),
            Reply::Bytes(b) => String::from_utf8(b).map_err(|_| Error::msg("not text")),
        }
    }
}
