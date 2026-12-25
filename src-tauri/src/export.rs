//! PNG export IO. The renderer runs in the WebView; Rust verifies the bytes are
//! a real PNG before writing them to the user-chosen destination.

use crate::project::{validate_save_path, write_atomic, SavedFile};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use std::path::{Path, PathBuf};

pub const PNG_SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
pub const MAX_PNG_BYTES: usize = 120 * 1024 * 1024;

pub fn decode_png_base64(data: &str) -> Result<Vec<u8>, String> {
    let trimmed = data.trim();
    if trimmed.is_empty() {
        return Err("PNG 数据为空".to_string());
    }
    let bytes = STANDARD
        .decode(trimmed)
        .map_err(|e| format!("PNG 数据不是有效的 base64：{e}"))?;
    if bytes.len() > MAX_PNG_BYTES {
        return Err(format!(
            "PNG 文件超过 {} MB 上限",
            MAX_PNG_BYTES / 1024 / 1024
        ));
    }
    if bytes.len() < PNG_SIGNATURE.len() || bytes[..8] != PNG_SIGNATURE {
        return Err("导出的数据不是有效的 PNG 图片".to_string());
    }
    Ok(bytes)
}

pub fn write_png_file(path: &Path, data: &str) -> Result<SavedFile, String> {
    validate_save_path(path)?;
    let bytes = decode_png_base64(data)?;
    write_atomic(path, &bytes)?;
    Ok(SavedFile {
        path: path.to_string_lossy().to_string(),
        bytes: bytes.len() as u64,
    })
}

#[tauri::command]
pub async fn write_png(path: String, data: String) -> Result<SavedFile, String> {
    let path = PathBuf::from(path);
    tauri::async_runtime::spawn_blocking(move || write_png_file(&path, &data))
        .await
        .map_err(|e| format!("导出任务执行失败：{e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn encoded(bytes: &[u8]) -> String {
        STANDARD.encode(bytes)
    }

    fn tiny_png() -> Vec<u8> {
        // A 1x1 transparent PNG, valid signature and IHDR/IDAT/IEND chunks.
        STANDARD
            .decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
            .unwrap()
    }

    #[test]
    fn accepts_real_png_and_writes_file() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("长图.png");
        let bytes = tiny_png();
        let saved = write_png_file(&target, &encoded(&bytes)).unwrap();
        assert_eq!(saved.bytes, bytes.len() as u64);
        assert_eq!(fs::read(&target).unwrap(), bytes);
    }

    #[test]
    fn overwrites_existing_png() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("shot.png");
        let png = tiny_png();
        write_png_file(&target, &encoded(&png)).unwrap();
        write_png_file(&target, &encoded(&png)).unwrap();
        assert_eq!(fs::read(&target).unwrap(), png);
    }

    #[test]
    fn rejects_bad_base64_empty_and_non_png() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("x.png");
        assert!(write_png_file(&target, "").unwrap_err().contains("为空"));
        assert!(write_png_file(&target, "%%%not-base64%%%").unwrap_err().contains("base64"));
        assert!(write_png_file(&target, &encoded(b"GIF89a not png")).unwrap_err().contains("PNG"));
        assert!(write_png_file(&target, &encoded(&[0x89, b'P', b'N', b'G'])).unwrap_err().contains("PNG"));
        assert!(!target.exists());
    }

    #[test]
    fn rejects_relative_path() {
        let err = write_png_file(Path::new("a.png"), &encoded(&tiny_png())).unwrap_err();
        assert!(err.contains("绝对路径"), "{err}");
    }

    #[test]
    fn size_limit_constant_is_positive() {
        assert!(MAX_PNG_BYTES >= 32 * 1024 * 1024);
        assert_eq!(&PNG_SIGNATURE[1..4], b"PNG");
    }
}
