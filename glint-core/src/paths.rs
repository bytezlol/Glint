use std::path::PathBuf;
use std::sync::OnceLock;

pub const PREVIEW: bool = option_env!("GLINT_PREVIEW").is_some();

static DATA: OnceLock<PathBuf> = OnceLock::new();

pub fn data_dir() -> &'static PathBuf {
    DATA.get_or_init(|| {
        let dir = base().join(match option_env!("GLINT_PREVIEW") {
            Some(profile) if profile.parse::<u32>().is_ok_and(|n| n > 1) => format!("glint-preview-{profile}"),
            Some(_) => "glint-preview".into(),
            None => "glint".into(),
        });
        let _ = std::fs::create_dir_all(&dir);
        dir
    })
}

fn env(key: &str) -> Option<PathBuf> {
    std::env::var_os(key).filter(|v| !v.is_empty()).map(PathBuf::from)
}

pub fn home() -> PathBuf {
    env("USERPROFILE").filter(|_| cfg!(windows)).or_else(|| env("HOME")).unwrap_or_else(|| PathBuf::from("."))
}

fn base() -> PathBuf {
    if cfg!(windows) {
        env("APPDATA").unwrap_or_else(home)
    } else if cfg!(target_os = "macos") {
        home().join("Library/Application Support")
    } else {
        env("XDG_CONFIG_HOME").unwrap_or_else(|| home().join(".config"))
    }
}

pub fn data(name: &str) -> PathBuf {
    data_dir().join(name)
}
