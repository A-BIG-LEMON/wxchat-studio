//! Project file IO. All paths arrive from a user-controlled native dialog;
//! the frontend never sees ambient filesystem access.

use serde::Serialize;
use serde_json::Value;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub const MAX_PROJECT_BYTES: u64 = 200 * 1024 * 1024;
pub const PROJECT_SCHEMA_VERSION: u64 = 1;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedProject {
    pub path: String,
    pub contents: String,
    pub bytes: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedFile {
    pub path: String,
    pub bytes: u64,
}

/// Validate the parts of the project envelope the backend relies on.
/// The frontend performs deep schema validation and normalization.
pub fn validate_project_text(contents: &str) -> Result<(), String> {
    if contents.trim().is_empty() {
        return Err("项目内容为空".to_string());
    }
    if contents.len() as u64 > MAX_PROJECT_BYTES {
        return Err(format!(
            "项目内容超过 {} MB 上限",
            MAX_PROJECT_BYTES / 1024 / 1024
        ));
    }

    let value: Value =
        serde_json::from_str(contents).map_err(|e| format!("项目不是有效的 JSON：{e}"))?;
    let obj = value
        .as_object()
        .ok_or_else(|| "项目根节点必须是 JSON 对象".to_string())?;

    match obj.get("schemaVersion").and_then(Value::as_u64) {
        Some(v) if v == PROJECT_SCHEMA_VERSION => {}
        Some(v) => {
            return Err(format!(
                "不支持的项目版本 {v}，当前仅支持版本 {PROJECT_SCHEMA_VERSION}"
            ))
        }
        None => return Err("缺少整数 schemaVersion，不是有效的微聊工坊项目".to_string()),
    }

    for key in ["users", "messages", "stickerCategories", "stickers", "favoriteEmojis"] {
        if !obj.get(key).map(Value::is_array).unwrap_or(false) {
            return Err(format!("项目缺少数组字段 {key}"));
        }
    }
    for key in ["meta", "chat", "appearance", "statusBar"] {
        if !obj.get(key).map(Value::is_object).unwrap_or(false) {
            return Err(format!("项目缺少对象字段 {key}"));
        }
    }

    let users = obj.get("users").and_then(Value::as_array).unwrap();
    let has_me = users
        .iter()
        .any(|u| u.get("isMe").and_then(Value::as_bool) == Some(true));
    if !has_me {
        return Err("项目里没有标记为自己的参与者".to_string());
    }

    Ok(())
}

pub fn validate_save_path(path: &Path) -> Result<(), String> {
    if path.as_os_str().is_empty() {
        return Err("保存路径为空".to_string());
    }
    if !path.is_absolute() {
        return Err("保存路径必须是绝对路径".to_string());
    }
    let Some(parent) = path.parent() else {
        return Err("无法确定保存目录".to_string());
    };
    if path.file_name().is_none() {
        return Err("保存路径缺少文件名".to_string());
    }
    if path.is_dir() {
        return Err("目标路径是一个文件夹，无法作为文件保存".to_string());
    }
    if !parent.is_dir() {
        return Err(format!("保存目录不存在：{}", parent.display()));
    }
    Ok(())
}

/// Write bytes through a uniquely named sibling temp file, then atomically
/// replace the destination. A crash can leave at most a hidden temp file,
/// never a truncated project or PNG.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    validate_save_path(path)?;
    let parent = path.parent().ok_or_else(|| "无法确定保存目录".to_string())?;
    let mut temp = tempfile::Builder::new()
        .prefix(".wxchat-tmp-")
        .tempfile_in(parent)
        .map_err(|e| format!("无法在目标目录创建临时文件：{e}"))?;
    temp.write_all(bytes)
        .map_err(|e| format!("写入临时文件失败：{e}"))?;
    temp.as_file()
        .sync_all()
        .map_err(|e| format!("刷新文件到磁盘失败：{e}"))?;
    temp.persist(path)
        .map_err(|e| format!("替换目标文件失败：{}", e.error))?;
    Ok(())
}

pub fn read_project_file(path: &Path) -> Result<OpenedProject, String> {
    if path.as_os_str().is_empty() {
        return Err("项目路径为空".to_string());
    }
    let meta = fs::metadata(path).map_err(|e| format!("无法读取项目文件：{e}"))?;
    if !meta.is_file() {
        return Err("所选路径不是文件".to_string());
    }
    if meta.len() > MAX_PROJECT_BYTES {
        return Err(format!(
            "项目文件 {} MB，超过 {} MB 上限",
            (meta.len() as f64 / 1024.0 / 1024.0).ceil(),
            MAX_PROJECT_BYTES / 1024 / 1024
        ));
    }

    let file = File::open(path).map_err(|e| format!("无法打开项目文件：{e}"))?;
    // Read one byte past the limit so concurrent growth cannot slip past us.
    let mut raw = Vec::with_capacity(meta.len() as usize);
    file.take(MAX_PROJECT_BYTES + 1)
        .read_to_end(&mut raw)
        .map_err(|e| format!("读取项目文件失败：{e}"))?;
    if raw.len() as u64 > MAX_PROJECT_BYTES {
        return Err(format!(
            "项目文件超过 {} MB 上限",
            MAX_PROJECT_BYTES / 1024 / 1024
        ));
    }
    let contents =
        String::from_utf8(raw).map_err(|_| "项目文件不是有效的 UTF-8 文本".to_string())?;
    validate_project_text(&contents)?;

    Ok(OpenedProject {
        path: path.to_string_lossy().to_string(),
        bytes: contents.len() as u64,
        contents,
    })
}

pub fn write_project_file(path: &Path, contents: &str) -> Result<SavedFile, String> {
    validate_project_text(contents)?;
    let bytes = contents.as_bytes();
    write_atomic(path, bytes)?;
    Ok(SavedFile {
        path: path.to_string_lossy().to_string(),
        bytes: bytes.len() as u64,
    })
}

#[tauri::command]
pub async fn read_project(path: String) -> Result<OpenedProject, String> {
    let path = PathBuf::from(path);
    tauri::async_runtime::spawn_blocking(move || read_project_file(&path))
        .await
        .map_err(|e| format!("读取任务执行失败：{e}"))?
}

#[tauri::command]
pub async fn write_project(path: String, contents: String) -> Result<SavedFile, String> {
    let path = PathBuf::from(path);
    tauri::async_runtime::spawn_blocking(move || write_project_file(&path, &contents))
        .await
        .map_err(|e| format!("保存任务执行失败：{e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valid_project_text(name: &str) -> String {
        let value = serde_json::json!({
            "schemaVersion": 1,
            "meta": {"id": "p_test", "name": name, "createdAt": "2026-12-24T20:00:00.000Z", "updatedAt": "2026-12-24T20:00:00.000Z"},
            "chat": {"title": "测试", "unreadCount": 0, "showUnread": false, "inputMode": "voice", "inputText": "可按住 转文字"},
            "appearance": {"background": null, "showSimulationMark": true, "markerText": "模拟内容 · 仅供创作"},
            "statusBar": {"hour": 16, "minute": 25, "battery": 64, "charging": false, "signal": 3, "network": "5g", "wifiBars": 3, "muted": true, "source": "manual"},
            "users": [{"id": "u_me", "name": "小柠檬", "avatar": null, "isMe": true}],
            "messages": [],
            "stickerCategories": [{"id": "cat_default", "name": "默认"}],
            "stickers": [],
            "favoriteEmojis": []
        });
        serde_json::to_string(&value).unwrap()
    }

    #[test]
    fn roundtrip_save_and_read() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("聊天 test.wxchat");
        let original = valid_project_text("第一阶段测试");
        let saved = write_project_file(&target, &original).unwrap();
        assert!(saved.bytes > 0);
        let opened = read_project_file(&target).unwrap();
        assert_eq!(opened.contents, original);
        assert_eq!(opened.bytes, original.len() as u64);
        assert_eq!(PathBuf::from(&opened.path), target);
    }

    #[test]
    fn overwrite_existing_file_atomically_leaves_no_temp_files() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("a.wxchat");
        write_project_file(&target, &valid_project_text("旧")).unwrap();
        let newer = valid_project_text("新版本");
        write_project_file(&target, &newer).unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), newer);
        let leftovers: Vec<_> = fs::read_dir(dir.path())
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().starts_with(".wxchat-tmp-"))
            .collect();
        assert!(leftovers.is_empty(), "leftover temp files: {leftovers:?}");
    }

    #[test]
    fn rejects_invalid_json_and_wrong_versions() {
        assert!(validate_project_text("{not json").unwrap_err().contains("JSON"));
        let wrong = valid_project_text("x").replace("\"schemaVersion\":1", "\"schemaVersion\":99");
        assert!(validate_project_text(&wrong).unwrap_err().contains("99"));
        let mut value: Value = serde_json::from_str(&valid_project_text("x")).unwrap();
        value.as_object_mut().unwrap().remove("schemaVersion");
        assert!(validate_project_text(&value.to_string()).unwrap_err().contains("schemaVersion"));
        let mut value: Value = serde_json::from_str(&valid_project_text("x")).unwrap();
        value["users"][0]["isMe"] = Value::Bool(false);
        assert!(validate_project_text(&value.to_string()).unwrap_err().contains("自己"));
    }

    #[test]
    fn rejects_missing_fields_and_empty_text() {
        assert!(validate_project_text("   ").unwrap_err().contains("为空"));
        let mut value: Value = serde_json::from_str(&valid_project_text("x")).unwrap();
        value.as_object_mut().unwrap().remove("messages");
        assert!(validate_project_text(&value.to_string()).unwrap_err().contains("messages"));
    }

    #[test]
    fn rejects_relative_and_missing_directories() {
        let dir = tempfile::tempdir().unwrap();
        let relative = Path::new("relative.wxchat");
        assert!(write_project_file(relative, &valid_project_text("x")).unwrap_err().contains("绝对路径"));
        let missing = dir.path().join("不存在目录").join("a.wxchat");
        let err = write_project_file(&missing, &valid_project_text("x")).unwrap_err();
        assert!(err.contains("目录不存在"), "{err}");
        assert!(write_atomic(dir.path(), b"x").is_err());
    }

    #[test]
    fn read_rejects_non_utf8_and_too_large_files() {
        let dir = tempfile::tempdir().unwrap();
        let bad = dir.path().join("bad.wxchat");
        fs::write(&bad, [0xff, 0xfe, 0xfd]).unwrap();
        assert!(read_project_file(&bad).unwrap_err().contains("UTF-8"));

        let huge = dir.path().join("huge.wxchat");
        let f = File::create(&huge).unwrap();
        f.set_len(MAX_PROJECT_BYTES + 1).unwrap();
        let err = read_project_file(&huge).unwrap_err();
        assert!(err.contains("上限"), "{err}");
    }

    #[test]
    fn missing_file_reports_error() {
        let dir = tempfile::tempdir().unwrap();
        let err = read_project_file(&dir.path().join("nope.wxchat")).unwrap_err();
        assert!(err.contains("无法读取项目文件"));
    }
}
