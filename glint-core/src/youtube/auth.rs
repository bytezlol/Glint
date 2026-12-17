use crate::error::{Error, Result};
use crate::http::client;
use crate::paths;
use parking_lot::Mutex;
use regex::Regex;
use serde::Serialize;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::LazyLock;
use std::time::{Duration, Instant};

pub const TV_UA: &str = "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/25.lts.30.1034943-gold (unlike Gecko), Unknown_TV_Unknown_0/Unknown (Unknown, Unknown)";
const TV_PAGE: &str = "https://www.youtube.com/tv";
const DEVICE_CODE_URL: &str = "https://www.youtube.com/o/oauth2/device/code";
const TOKEN_URL: &str = "https://www.youtube.com/o/oauth2/token";
const SCOPE: &str = "http://gdata.youtube.com https://www.googleapis.com/auth/youtube-paid-content";

#[derive(Clone)]
struct OAuthClient {
    id: String,
    secret: String,
}

struct Tokens {
    access: String,
    refresh: String,
    kind: String,
    expires: Instant,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Code {
    user_code: String,
    verification_url: String,
    expires_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "state", rename_all = "kebab-case")]
pub enum Status {
    SignedOut,
    Waiting {
        code: Code,
    },
    SignedIn {
        #[serde(skip_serializing_if = "Option::is_none")]
        name: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        photo: Option<String>,
    },
    Error {
        message: String,
    },
}

static CLIENT: LazyLock<tokio::sync::Mutex<Option<OAuthClient>>> = LazyLock::new(Default::default);
static TOKENS: LazyLock<Mutex<Option<Tokens>>> = LazyLock::new(Default::default);
static STATUS: LazyLock<Mutex<Status>> = LazyLock::new(|| Mutex::new(Status::SignedOut));
static FLOW: AtomicU64 = AtomicU64::new(0);

fn set_status(s: Status) {
    *STATUS.lock() = s.clone();
    crate::host::emit("youtube:status", s);
}

pub fn status() -> Status {
    STATUS.lock().clone()
}

pub fn is_signed_in() -> bool {
    TOKENS.lock().is_some()
}

static BASE_SCRIPT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"/s/_/kabuki/_/js/[^'"\\]+?m=base"#).unwrap());
static CLIENT_KEYS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"clientId:"([^"]+)",[^"]*?:"([^"]+)""#).unwrap());

async fn oauth_client() -> Result<OAuthClient> {
    let mut cached = CLIENT.lock().await;
    if let Some(c) = cached.as_ref() {
        return Ok(c.clone());
    }
    let page = client().get(TV_PAGE).header("user-agent", TV_UA).send().await?.text().await?;
    let script = BASE_SCRIPT.find(&page).ok_or_else(|| Error::msg("YouTube TV base script was not found."))?.as_str();
    let base = client().get(format!("https://www.youtube.com{script}")).header("user-agent", TV_UA).send().await?.text().await?;
    let caps = CLIENT_KEYS.captures(&base).ok_or_else(|| Error::msg("YouTube TV sign-in client was not found."))?;
    let c = OAuthClient { id: caps[1].to_owned(), secret: caps[2].to_owned() };
    *cached = Some(c.clone());
    Ok(c)
}

async fn token_request(grant: Value, keep_refresh: Option<&str>) -> std::result::Result<Tokens, String> {
    let res = client().post(TOKEN_URL).json(&grant).send().await.map_err(|_| "network".to_owned())?;
    let ok = res.status().is_success();
    let status = res.status().as_u16();
    let body: Value = res.json().await.unwrap_or_default();
    if let Some(e) = body["error"].as_str() {
        return Err(e.to_owned());
    }
    let access = body["access_token"].as_str();
    let refresh = body["refresh_token"].as_str().or(keep_refresh);
    match (ok, access, refresh) {
        (true, Some(a), Some(r)) => Ok(Tokens {
            access: a.to_owned(),
            refresh: r.to_owned(),
            kind: body["token_type"].as_str().unwrap_or("Bearer").to_owned(),
            expires: Instant::now() + Duration::from_secs(body["expires_in"].as_u64().unwrap_or(3600)),
        }),
        _ => Err(format!("http_{status}")),
    }
}

fn file() -> std::path::PathBuf {
    paths::data("youtube-auth.dat")
}

fn save() {
    let refresh = TOKENS.lock().as_ref().map(|t| t.refresh.clone());
    match refresh {
        None => {
            let _ = std::fs::remove_file(file());
        }
        Some(r) => match protect(json!({ "refreshToken": r }).to_string().as_bytes()) {
            Some(sealed) => {
                let _ = std::fs::write(file(), sealed);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let _ = std::fs::set_permissions(file(), std::fs::Permissions::from_mode(0o600));
                }
            }
            None => log::error!("couldn't encrypt the YouTube sign-in"),
        },
    }
}

pub async fn restore() {
    let Some(plain) = std::fs::read(file()).ok().and_then(|b| unprotect(&b)) else { return };
    let Some(refresh) = serde_json::from_slice::<Value>(&plain).ok().and_then(|v| v["refreshToken"].as_str().map(str::to_owned)) else { return };
    *TOKENS.lock() = Some(Tokens { access: String::new(), refresh, kind: "Bearer".into(), expires: Instant::now() });
    set_status(Status::SignedIn { name: None, photo: None });
    load_profile().await;
}

pub async fn start() -> Result<Code> {
    let flow = FLOW.fetch_add(1, Ordering::SeqCst) + 1;
    let c = oauth_client().await?;
    let res = client()
        .post(DEVICE_CODE_URL)
        .json(&json!({ "client_id": c.id, "scope": SCOPE, "device_id": uuid::Uuid::new_v4().to_string(), "device_model": "ytlr::" }))
        .send()
        .await?;
    let ok = res.status().is_success();
    let body: Value = res.json().await.unwrap_or_default();
    let (Some(device), Some(user_code), true) = (body["device_code"].as_str(), body["user_code"].as_str(), ok) else {
        return Err(Error::msg(format!("YouTube sign-in failed ({})", body["error"].as_str().unwrap_or("no code"))));
    };
    let lifetime = body["expires_in"].as_u64().unwrap_or(1800);
    let code = Code {
        user_code: user_code.to_owned(),
        verification_url: body["verification_url"].as_str().unwrap_or("https://www.youtube.com/activate").to_owned(),
        expires_at: chrono::Utc::now().timestamp_millis() as u64 + lifetime * 1000,
    };
    set_status(Status::Waiting { code: code.clone() });
    let device = device.to_owned();
    let mut interval = body["interval"].as_u64().unwrap_or(5);
    crate::host::spawn(async move {
        let deadline = Instant::now() + Duration::from_secs(lifetime);
        while Instant::now() < deadline && FLOW.load(Ordering::SeqCst) == flow {
            tokio::time::sleep(Duration::from_secs(interval)).await;
            if FLOW.load(Ordering::SeqCst) != flow {
                return;
            }
            let grant = json!({ "client_id": c.id, "client_secret": c.secret, "code": device, "grant_type": "http://oauth.net/grant_type/device/1.0" });
            match token_request(grant, None).await {
                Ok(tokens) => {
                    *TOKENS.lock() = Some(tokens);
                    save();
                    set_status(Status::SignedIn { name: None, photo: None });
                    load_profile().await;
                    return;
                }
                Err(e) if e == "slow_down" => interval += 5,
                Err(e) if e == "authorization_pending" || e == "network" => {}
                Err(e) => {
                    let message = if e == "access_denied" { "You declined the sign-in.".into() } else { format!("Sign-in failed ({e}).") };
                    set_status(Status::Error { message });
                    return;
                }
            }
        }
        if FLOW.load(Ordering::SeqCst) == flow && matches!(status(), Status::Waiting { .. }) {
            set_status(Status::Error { message: "The code expired. Try again.".into() });
        }
    });
    Ok(code)
}

pub fn cancel() {
    FLOW.fetch_add(1, Ordering::SeqCst);
    if matches!(status(), Status::Waiting { .. }) {
        set_status(if is_signed_in() { Status::SignedIn { name: None, photo: None } } else { Status::SignedOut });
    }
}

pub fn sign_out() {
    FLOW.fetch_add(1, Ordering::SeqCst);
    *TOKENS.lock() = None;
    save();
    set_status(Status::SignedOut);
}

pub async fn authorization() -> Result<Option<String>> {
    static REFRESH: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _guard = REFRESH.lock().await;
    let refresh = {
        let t = TOKENS.lock();
        let Some(t) = t.as_ref() else { return Ok(None) };
        if t.expires > Instant::now() + Duration::from_secs(60) {
            return Ok(Some(format!("{} {}", t.kind, t.access)));
        }
        t.refresh.clone()
    };
    let c = oauth_client().await?;
    let grant = json!({ "client_id": c.id, "client_secret": c.secret, "refresh_token": refresh, "grant_type": "refresh_token" });
    let result = token_request(grant, Some(&refresh)).await;
    let mut current = TOKENS.lock();
    if current.as_ref().is_none_or(|t| t.refresh != refresh) {
        return Ok(None);
    }
    match result {
        Ok(t) => {
            let header = format!("{} {}", t.kind, t.access);
            *current = Some(t);
            Ok(Some(header))
        }
        Err(e) => {
            drop(current);
            if e == "invalid_grant" {
                sign_out();
            }
            Err(Error::msg(format!("YouTube sign-in expired ({e})")))
        }
    }
}

static ACCOUNT_NAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#""accountName":\{"(?:simpleText|runs)":(?:"([^"]+)"|\[\{"text":"([^"]+)")"#).unwrap());
static ACCOUNT_PHOTO: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#""accountPhoto":\{"thumbnails":\[\{"url":"([^"]+)""#).unwrap());

async fn load_profile() {
    let Ok(Some(auth)) = authorization().await else { return };
    let res = client()
        .post("https://www.youtube.com/youtubei/v1/account/accounts_list?prettyPrint=false")
        .header("authorization", auth)
        .header("user-agent", TV_UA)
        .header("x-youtube-client-name", "7")
        .header("x-youtube-client-version", "7.20260707.07.00")
        .json(&json!({ "context": { "client": { "clientName": "TVHTML5", "clientVersion": "7.20260707.07.00", "hl": "en", "gl": "US" } } }))
        .send()
        .await;
    let Ok(text) = (match res {
        Ok(r) => r.text().await,
        Err(e) => Err(e),
    }) else {
        return;
    };
    let name = ACCOUNT_NAME.captures(&text).and_then(|c| c.get(1).or(c.get(2))).map(|m| m.as_str().to_owned());
    let photo = ACCOUNT_PHOTO.captures(&text).map(|c| c[1].to_owned());
    if matches!(status(), Status::SignedIn { .. }) {
        set_status(Status::SignedIn { name, photo });
    }
}

#[cfg(windows)]
pub(crate) fn protect(data: &[u8]) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB};
    unsafe {
        let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
        let mut output = CRYPT_INTEGER_BLOB::default();
        CryptProtectData(&input, None, None, None, None, 0, &mut output).ok()?;
        let sealed = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData as _)));
        Some(sealed)
    }
}

#[cfg(windows)]
pub(crate) fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};
    unsafe {
        let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
        let mut output = CRYPT_INTEGER_BLOB::default();
        CryptUnprotectData(&input, None, None, None, None, 0, &mut output).ok()?;
        let plain = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData as _)));
        Some(plain)
    }
}

#[cfg(not(windows))]
pub(crate) fn protect(data: &[u8]) -> Option<Vec<u8>> {
    Some(data.to_vec())
}

#[cfg(not(windows))]
pub(crate) fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
    Some(data.to_vec())
}
