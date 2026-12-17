use crate::error::{Error, Result};
use crate::http::client;
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const LATEST: &str = "https://api.github.com/repos/bytezlol/Glint/releases/latest";

static BUILD_MARK: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| regex::Regex::new(r"<!--\s*glint-build:\s*(\d+)\s*-->").unwrap());

pub fn build() -> u64 {
    option_env!("GLINT_BUILD").and_then(|b| b.parse().ok()).unwrap_or(0)
}

fn build_of(body: &str) -> u64 {
    BUILD_MARK.captures(body).and_then(|c| c[1].parse().ok()).unwrap_or(0)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    version: String,
    current: String,
    notes: String,
    date: Option<String>,
    url: String,
    size: u64,
    same_version: bool,
    build: u64,
}

#[derive(Clone, Serialize)]
struct Progress {
    done: u64,
    total: u64,
}

fn parse(v: &str) -> Vec<u64> {
    v.trim_start_matches('v').split(['.', '-']).take(3).map(|p| p.parse().unwrap_or(0)).collect()
}

fn newer(latest: &str, current: &str) -> bool {
    parse(latest) > parse(current)
}

async fn latest() -> Result<Value> {
    let res = client().get(LATEST).header("accept", "application/vnd.github+json").timeout(Duration::from_secs(15)).send().await?;
    if !res.status().is_success() {
        return Err(Error::msg(format!("GitHub answered HTTP {}", res.status().as_u16())));
    }
    Ok(res.json().await?)
}

#[derive(Clone, Copy)]
enum Package {
    Setup,
    MacApp,
    AppImage,
    Deb,
    Rpm,
}

impl Package {
    fn current() -> Option<Self> {
        if cfg!(windows) {
            return Some(Self::Setup);
        }
        if cfg!(target_os = "macos") {
            return Some(Self::MacApp);
        }
        if std::env::var_os("APPIMAGE").is_some() {
            return Some(Self::AppImage);
        }
        if std::fs::read_to_string("/var/lib/dpkg/status").is_ok_and(|s| s.contains("\nPackage: glint\n")) {
            return Some(Self::Deb);
        }
        std::env::current_exe().ok().filter(|e| e.starts_with("/usr")).map(|_| Self::Rpm)
    }

    fn suffix(self) -> &'static str {
        match self {
            Self::Setup => "-setup.exe",
            Self::MacApp => ".app.tar.gz",
            Self::AppImage => ".AppImage",
            Self::Deb => ".deb",
            Self::Rpm => ".rpm",
        }
    }

    fn looks_right(self, bytes: &[u8]) -> bool {
        let magic: &[u8] = match self {
            Self::Setup => b"MZ",
            Self::MacApp => &[0x1f, 0x8b],
            Self::AppImage => b"\x7fELF",
            Self::Deb => b"!<arch>",
            Self::Rpm => &[0xed, 0xab, 0xee, 0xdb],
        };
        bytes.len() > 1_000_000 && bytes.starts_with(magic)
    }
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Option<Update>> {
    let Some(package) = Package::current() else { return Ok(None) };
    update_for(&latest().await?, package, app.package_info().version.to_string(), build())
}

fn update_for(release: &Value, package: Package, current: String, mine: u64) -> Result<Option<Update>> {
    let tag = release["tag_name"].as_str().unwrap_or_default();
    let body = release["body"].as_str().unwrap_or_default();
    let newer_version = newer(tag, &current);
    let newer_build = parse(tag) == parse(&current) && mine > 0 && build_of(body) > mine;
    if release["draft"] == true || release["prerelease"] == true || !(newer_version || newer_build) {
        return Ok(None);
    }
    let asset = crate::json::arr(&release["assets"])
        .iter()
        .find(|a| a["name"].as_str().is_some_and(|n| n.ends_with(package.suffix())))
        .ok_or_else(|| Error::msg("The update isn't ready yet."))?;
    let notes = BUILD_MARK.replace_all(body, "");
    let notes = notes.split("**Download**").next().unwrap_or(&notes).trim().to_owned();
    Ok(Some(Update {
        version: tag.trim_start_matches('v').to_owned(),
        current,
        notes,
        date: release["published_at"].as_str().map(str::to_owned),
        url: asset["browser_download_url"].as_str().unwrap_or_default().to_owned(),
        size: asset["size"].as_u64().unwrap_or(0),
        same_version: !newer_version,
        build: build_of(body),
    }))
}

#[tauri::command]
pub async fn update_install(app: AppHandle, url: String) -> Result<()> {
    if crate::paths::PREVIEW {
        return Err(Error::msg("Install updates from your regular copy of Glint."));
    }
    let package = Package::current().ok_or_else(|| Error::msg("This copy of Glint can't update itself."))?;
    let parsed = url::Url::parse(&url).map_err(|_| Error::msg("bad download link"))?;
    let trusted = parsed.scheme() == "https"
        && parsed.host_str() == Some("github.com")
        && parsed.path().starts_with("/bytezlol/Glint/releases/download/")
        && parsed.path().ends_with(package.suffix());
    if !trusted {
        return Err(Error::msg("Updates only come from Glint's GitHub releases."));
    }
    let mut res = client().get(parsed).send().await?.error_for_status()?;
    let total = res.content_length().unwrap_or(0);
    let mut bytes = Vec::with_capacity(total as usize);
    let mut last = 0;
    while let Some(chunk) = res.chunk().await? {
        bytes.extend_from_slice(&chunk);
        let done = bytes.len() as u64;
        if done - last > 256 * 1024 || done == total {
            last = done;
            let _ = app.emit("update:progress", Progress { done, total });
        }
    }
    if !package.looks_right(&bytes) {
        return Err(Error::msg("The download looks broken. Try again later."));
    }
    let file = std::env::temp_dir().join(format!("glint-update{}", package.suffix()));
    std::fs::write(&file, &bytes)?;
    tauri::async_runtime::spawn_blocking(move || install(package, &file)).await.map_err(|_| Error::msg("The update stopped halfway. Try again."))??;
    app.exit(0);
    Ok(())
}

#[cfg(windows)]
fn install(_package: Package, file: &std::path::Path) -> Result<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let exe = std::env::current_exe()?;
    let q = |p: &std::path::Path| p.to_string_lossy().replace('\'', "''");
    let script = format!(
        "Wait-Process -Id {} -ErrorAction SilentlyContinue; Start-Process -FilePath '{}' -ArgumentList '/S' -WindowStyle Hidden -Wait; Remove-Item -LiteralPath '{}' -ErrorAction SilentlyContinue; Start-Process -FilePath '{}' -ArgumentList '--updated'",
        std::process::id(),
        q(file),
        q(file),
        q(&exe)
    );
    std::process::Command::new("powershell").args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script]).creation_flags(CREATE_NO_WINDOW).spawn()?;
    Ok(())
}

#[cfg(unix)]
fn install(package: Package, file: &std::path::Path) -> Result<()> {
    use std::path::{Path, PathBuf};
    use std::process::Command;
    let exe = std::env::current_exe()?;
    let run = |cmd: &mut Command, fail: &str| match cmd.status() {
        Ok(s) if s.success() => Ok(()),
        _ => Err(Error::msg(fail.to_owned())),
    };
    let swap = |new: &Path, target: &Path| -> Result<()> {
        let parent = target.parent().ok_or_else(|| Error::msg("Glint can't find where it's installed."))?;
        let old = parent.join(format!(".glint-old-{}", std::process::id()));
        std::fs::rename(target, &old).map_err(|_| Error::msg("Glint can't write to the folder it's installed in."))?;
        if let Err(e) = std::fs::rename(new, target) {
            let _ = std::fs::rename(&old, target);
            return Err(e.into());
        }
        let _ = if old.is_dir() { std::fs::remove_dir_all(&old) } else { std::fs::remove_file(&old) };
        Ok(())
    };
    let relaunch: Vec<PathBuf> = match package {
        Package::MacApp => {
            let bundle = exe
                .ancestors()
                .nth(3)
                .filter(|b| b.extension().is_some_and(|e| e == "app"))
                .ok_or_else(|| Error::msg("Glint isn't running from its app bundle."))?;
            let stage = bundle.with_file_name(".glint-update");
            let _ = std::fs::remove_dir_all(&stage);
            std::fs::create_dir_all(&stage)?;
            run(Command::new("tar").arg("-xzf").arg(file).arg("-C").arg(&stage), "The update couldn't be unpacked.")?;
            let new = std::fs::read_dir(&stage)?
                .flatten()
                .map(|e| e.path())
                .find(|p| p.extension().is_some_and(|e| e == "app"))
                .ok_or_else(|| Error::msg("The update is missing the app."))?;
            let done = swap(&new, bundle);
            let _ = std::fs::remove_dir_all(&stage);
            done?;
            let _ = Command::new("xattr").arg("-dr").arg("com.apple.quarantine").arg(bundle).status();
            vec!["open".into(), "-n".into(), bundle.into(), "--args".into(), "--updated".into()]
        }
        Package::AppImage => {
            let target = PathBuf::from(std::env::var_os("APPIMAGE").unwrap_or_default());
            let new = target.with_file_name(".glint-update.AppImage");
            std::fs::copy(file, &new).map_err(|_| Error::msg("Glint can't write to the folder it's installed in."))?;
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&new, std::fs::Permissions::from_mode(0o755))?;
            swap(&new, &target)?;
            vec![target, "--updated".into()]
        }
        Package::Deb => {
            run(Command::new("pkexec").arg("dpkg").arg("-i").arg(file), "The update was cancelled.")?;
            vec![exe, "--updated".into()]
        }
        Package::Rpm => {
            run(Command::new("pkexec").args(["rpm", "-U", "--replacepkgs"]).arg(file), "The update was cancelled.")?;
            vec![exe, "--updated".into()]
        }
        Package::Setup => return Err(Error::msg("This update is for Windows.")),
    };
    let _ = std::fs::remove_file(file);
    Command::new("sh")
        .args(["-c", "while kill -0 \"$1\" 2>/dev/null; do sleep 0.2; done; shift; exec \"$@\"", "sh"])
        .arg(std::process::id().to_string())
        .args(&relaunch)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{build_of, newer, update_for, Package};
    use serde_json::json;

    #[test]
    fn same_version_updates_only_install_a_newer_published_build() {
        let mut release = json!({
            "tag_name": "v1.3.2",
            "body": "Playback fixes\n**Download**\n<!-- discord-glint-build: 24 -->\n<!-- glint-build: 25 -->",
            "assets": [{"name": "Glint_1.3.2_x64-setup.exe", "browser_download_url": "https://github.com/bytezlol/Glint/releases/download/v1.3.2/Glint_1.3.2_x64-setup.exe"}]
        });
        let check = |r: &serde_json::Value, mine| update_for(r, Package::Setup, "1.3.2".into(), mine).unwrap();
        let update = check(&release, 24).unwrap();
        assert!(update.same_version);
        assert_eq!(update.current, update.version);
        assert_eq!(update.build, 25);
        assert_eq!(update.notes, "Playback fixes");
        for build in [0, 25, 26] {
            assert!(check(&release, build).is_none());
        }
        for field in ["draft", "prerelease"] {
            release[field] = json!(true);
            assert!(check(&release, 24).is_none());
            release[field] = json!(false);
        }
        release["assets"] = json!([]);
        assert!(update_for(&release, Package::Setup, "1.3.2".into(), 24).is_err());
    }

    #[test]
    fn versions() {
        assert!(newer("v1.1.0", "1.0.0"));
        assert!(newer("v1.0.10", "1.0.9"));
        assert!(!newer("v1.0.0", "1.0.0"));
        assert!(!newer("v0.9.0", "1.0.0"));
        assert_eq!(
            build_of(
                "notes

<!-- glint-build: 42 -->"
            ),
            42
        );
        assert_eq!(build_of("no marker"), 0);
        assert_eq!(build_of("<!-- discord-glint-build: 24 -->\n<!-- glint-build: 25 -->"), 25);
    }
}
