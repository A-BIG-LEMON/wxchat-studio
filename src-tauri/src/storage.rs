//! Self-contained on-disk layout for WxChat Studio.
//!
//! Everything the app creates stays under one `data` directory next to the
//! executable. WebView2's runtime cache is redirected there as well. If the
//! executable directory is read-only (for example a shared Program Files
//! install), we fall back to the per-user local data directory and report it
//! through `storage_info` instead of silently spraying files around.

use serde::Serialize;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct StorageState {
    pub root: PathBuf,
    pub projects_dir: PathBuf,
    pub exports_dir: PathBuf,
    pub runtime_dir: PathBuf,
    pub portable: bool,
    pub fallback_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub root: String,
    pub projects_dir: String,
    pub exports_dir: String,
    pub runtime_dir: String,
    pub portable: bool,
    pub fallback_reason: Option<String>,
}

impl StorageState {
    pub fn info(&self) -> StorageInfo {
        StorageInfo {
            root: self.root.to_string_lossy().to_string(),
            projects_dir: self.projects_dir.to_string_lossy().to_string(),
            exports_dir: self.exports_dir.to_string_lossy().to_string(),
            runtime_dir: self.runtime_dir.to_string_lossy().to_string(),
            portable: self.portable,
            fallback_reason: self.fallback_reason.clone(),
        }
    }
}

fn layout_at(root: PathBuf, portable: bool, fallback_reason: Option<String>) -> io::Result<StorageState> {
    let projects_dir = root.join("projects");
    let exports_dir = root.join("exports");
    let runtime_dir = root.join("webview2");
    fs::create_dir_all(&projects_dir)?;
    fs::create_dir_all(&exports_dir)?;
    fs::create_dir_all(&runtime_dir)?;
    Ok(StorageState {
        root,
        projects_dir,
        exports_dir,
        runtime_dir,
        portable,
        fallback_reason,
    })
}

/// Resolve and create the storage layout. `override_root` is used by tests
/// (and by portable launchers) to pin the data directory explicitly.
pub fn init_storage(
    exe_dir: &Path,
    local_data_dir: &Path,
    override_root: Option<PathBuf>,
) -> io::Result<StorageState> {
    if let Some(root) = override_root.filter(|root| !root.as_os_str().is_empty()) {
        return layout_at(root, true, None);
    }

    let preferred = exe_dir.join("data");
    match layout_at(preferred.clone(), true, None) {
        Ok(state) => Ok(state),
        Err(error) => {
            let fallback = local_data_dir.join("WxChat Studio").join("data");
            let reason = format!(
                "安装目录不可写（{}）：{}；已改用用户数据目录 {}",
                preferred.display(),
                error,
                fallback.display()
            );
            layout_at(fallback, false, Some(reason))
        }
    }
}

/// Give a new project a collision-free path inside `data/projects`. Used by
/// plain Save of an unsaved canvas so users do not have to pick a folder.
pub fn unique_project_path(projects_dir: &Path, suggested_name: &str) -> PathBuf {
    let raw = Path::new(suggested_name)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("微信聊天项目.wxchat");
    let sanitized: String = raw
        .chars()
        .map(|ch| if matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || ch.is_control() { '_' } else { ch })
        .collect();
    let trimmed = sanitized.trim().trim_matches('.').trim();
    let file_name = if trimmed.is_empty() { "微信聊天项目.wxchat".to_string() } else { trimmed.to_string() };
    let file_name = if file_name.to_ascii_lowercase().ends_with(".wxchat") { file_name } else { format!("{file_name}.wxchat") };
    let stem = file_name.strip_suffix(".wxchat").unwrap_or(&file_name);

    let first = projects_dir.join(&file_name);
    if !first.exists() {
        return first;
    }
    for index in 2..10_000u32 {
        let candidate = projects_dir.join(format!("{stem} ({index}).wxchat"));
        if !candidate.exists() {
            return candidate;
        }
    }
    projects_dir.join(format!("{stem} ({}).wxchat", timestamp_suffix()))
}

fn timestamp_suffix() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0)
}

#[tauri::command]
pub fn storage_info(state: tauri::State<'_, StorageState>) -> StorageInfo {
    state.info()
}

#[tauri::command]
pub fn allocate_project_path(state: tauri::State<'_, StorageState>, suggested_name: String) -> Result<String, String> {
    Ok(unique_project_path(&state.projects_dir, &suggested_name)
        .to_string_lossy()
        .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_one_root_with_projects_exports_and_runtime() {
        let dir = tempfile::tempdir().unwrap();
        let state = init_storage(dir.path(), dir.path(), None).unwrap();
        assert_eq!(state.root, dir.path().join("data"));
        assert!(state.portable);
        assert!(state.fallback_reason.is_none());
        assert!(state.projects_dir.is_dir());
        assert!(state.exports_dir.is_dir());
        assert!(state.runtime_dir.is_dir());
        assert!(state.info().projects_dir.ends_with("projects"));
    }

    #[test]
    fn override_keeps_everything_under_requested_root() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("portable-data");
        let state = init_storage(dir.path().join("app").as_path(), dir.path(), Some(root.clone())).unwrap();
        assert_eq!(state.root, root);
        assert_eq!(state.projects_dir, root.join("projects"));
    }

    #[test]
    fn fallback_is_used_when_executable_directory_is_not_writable() {
        let dir = tempfile::tempdir().unwrap();
        let bogus_exe_dir = dir.path().join("not-a-directory");
        let local = dir.path().join("local");
        fs::write(&bogus_exe_dir, b"not a directory").unwrap();
        let state = init_storage(&bogus_exe_dir, &local, None).unwrap();
        assert!(!state.portable);
        assert!(state.fallback_reason.as_deref().unwrap_or("").contains("安装目录不可写"));
        assert_eq!(state.root, local.join("WxChat Studio").join("data"));
    }

    #[test]
    fn unique_project_path_never_overwrites_existing_files() {
        let dir = tempfile::tempdir().unwrap();
        let first = unique_project_path(dir.path(), "周末小聚.wxchat");
        assert_eq!(first.file_name().unwrap(), "周末小聚.wxchat");
        fs::write(&first, b"{}").unwrap();
        let second = unique_project_path(dir.path(), "周末小聚.wxchat");
        assert_eq!(second.file_name().unwrap(), "周末小聚 (2).wxchat");
        fs::write(&second, b"{}").unwrap();
        assert_eq!(unique_project_path(dir.path(), "周末小聚").file_name().unwrap(), "周末小聚 (3).wxchat");
    }

    #[test]
    fn unique_project_path_strips_directories_and_invalid_characters() {
        let dir = tempfile::tempdir().unwrap();
        let path = unique_project_path(dir.path(), r"..\..\evil:name?.wxchat");
        assert_eq!(path.file_name().unwrap(), "evil_name_.wxchat");
        assert_eq!(path.parent().unwrap(), dir.path());
    }
}
