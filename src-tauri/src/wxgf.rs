//! WXGF container reader and HEVC/alpha decoder bridge.
//!
//! Layout notes are based on the public `wechat-media` crate's
//! `wxgf_container.rs` documentation (wechat-media 4.15.0, MIT/Apache-2.0),
//! which describes the v0-v5 container read by the official desktop client.
//! This is an independent implementation: it walks the records so that an
//! animation's colour and alpha payloads can be rebuilt as two Annex-B HEVC
//! streams. FFmpeg performs the HEVC decode and `alphamerge`; the original
//! WXGF bytes are never modified.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

pub const MAX_VERSION: u16 = 5;
pub const MAX_DIMENSION: u32 = 4096;
pub const MAX_DECODED_PIXELS: u64 = 16_777_216;
pub const MAX_DECODE_FRAMES: usize = 600;
pub const DURATION_TICK_MS_ASSUMPTION: u32 = 10;

#[derive(Debug, Clone)]
pub struct WxgfError(pub String);

impl std::fmt::Display for WxgfError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for WxgfError {}
impl From<std::io::Error> for WxgfError {
    fn from(value: std::io::Error) -> Self {
        WxgfError(value.to_string())
    }
}
impl From<serde_json::Error> for WxgfError {
    fn from(value: serde_json::Error) -> Self {
        WxgfError(value.to_string())
    }
}

fn err<T: Into<String>>(message: T) -> WxgfError {
    WxgfError(message.into())
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WxgfAtom {
    pub id: u16,
    pub version: u8,
    pub payload_offset: usize,
    pub payload_len: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WxgfFrame {
    /// Raw duration field (the client tick unit is not documented here).
    pub duration_ticks: Option<u16>,
    pub disposal: Option<u8>,
    pub alpha: Option<(usize, usize)>,
    pub color: (usize, usize),
    pub alpha_len: usize,
    pub color_len: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WxgfInfo {
    pub format: String,
    pub version: u16,
    pub width: u32,
    pub height: u32,
    pub frame_count: usize,
    pub animated: bool,
    pub progressive: bool,
    pub loop_count: u16,
    pub has_alpha: bool,
    pub alpha_type: Option<u8>,
    pub fixed_duration: bool,
    pub fixed_duration_ticks: Option<u16>,
    pub fixed_disposal: bool,
    pub disposal: Option<u8>,
    pub palette_len: usize,
    pub header_len: usize,
    pub atoms: Vec<WxgfAtom>,
    pub alpha_payloads: usize,
    pub color_payloads: usize,
    pub alpha_bytes: usize,
    pub color_bytes: usize,
    pub total_duration_ticks: Option<u64>,
    /// Estimated with the explicitly stated assumption; not an official timing guarantee.
    pub estimated_frame_duration_ms: Option<u32>,
    pub estimated_duration_ms: Option<u64>,
    pub duration_tick_assumption_ms: u32,
    pub duration_note: String,
    pub supported: bool,
    pub unsupported_reason: Option<String>,
    pub source_bytes: usize,
}

pub struct WxgfDocument {
    pub info: WxgfInfo,
    pub frames: Vec<WxgfFrame>,
    pub alpha_stream: Vec<u8>,
    pub color_stream: Vec<u8>,
    pub trailing_bytes: usize,
}

struct Bits<'a> {
    bytes: &'a [u8],
    bit: usize,
}

impl<'a> Bits<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, bit: 0 }
    }
    fn read(&mut self, count: usize) -> Result<u32, WxgfError> {
        if count > 32 {
            return Err(err("wxgf_invalid: bit field too wide"));
        }
        let mut value = 0u32;
        for _ in 0..count {
            let byte = *self
                .bytes
                .get(self.bit / 8)
                .ok_or_else(|| err("wxgf_invalid: header bitfield out of bounds"))?;
            value = (value << 1) | u32::from((byte >> (7 - self.bit % 8)) & 1);
            self.bit += 1;
        }
        Ok(value)
    }
}

struct Cursor<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Cursor<'a> {
    fn new(bytes: &'a [u8], at: usize) -> Self {
        Self { bytes, at }
    }
    fn take(&mut self, count: usize) -> Result<(usize, usize), WxgfError> {
        let end = self
            .at
            .checked_add(count)
            .filter(|end| *end <= self.bytes.len())
            .ok_or_else(|| err("wxgf_invalid: truncated record"))?;
        let range = (self.at, end);
        self.at = end;
        Ok(range)
    }
    fn u8(&mut self) -> Result<u8, WxgfError> {
        Ok(self.bytes[self.take(1)?.0])
    }
    fn u16(&mut self) -> Result<u16, WxgfError> {
        let (start, _) = self.take(2)?;
        Ok(u16::from_be_bytes([self.bytes[start], self.bytes[start + 1]]))
    }
    fn u32(&mut self) -> Result<u32, WxgfError> {
        let (start, _) = self.take(4)?;
        Ok(u32::from_be_bytes(self.bytes[start..start + 4].try_into().unwrap()))
    }
    fn i32_len(&mut self) -> Result<usize, WxgfError> {
        let value = self.u32()? as i32;
        if value < 0 {
            return Err(err("wxgf_invalid: negative payload length"));
        }
        Ok(value as usize)
    }
    fn payload(&mut self) -> Result<(usize, usize), WxgfError> {
        let len = self.i32_len()?;
        self.take(len)
    }
}

/// Parse a WXGF buffer. No HEVC decoder is invoked here.
pub fn parse(bytes: &[u8]) -> Result<WxgfDocument, WxgfError> {
    if bytes.len() > 64 * 1024 * 1024 {
        return Err(err("wxgf_invalid: input exceeds 64 MiB"));
    }
    if bytes.len() < 15 || &bytes[..4] != b"wxgf" {
        return Err(err("wxgf_invalid: missing wxgf signature"));
    }
    let header_len = bytes[4] as usize;
    if header_len < 15 || header_len > bytes.len() {
        return Err(err("wxgf_invalid: header length out of bounds"));
    }
    let mut bits = Bits::new(&bytes[..header_len]);
    // The magic and one-byte header length occupy the first five bytes.
    bits.bit = 5 * 8;
    let version = bits.read(16)? as u16;
    if version > MAX_VERSION {
        return Err(err(format!("wxgf_invalid: unsupported version {version}")));
    }
    let width = bits.read(16)?;
    let height = bits.read(16)?;
    if width == 0
        || height == 0
        || width > MAX_DIMENSION
        || height > MAX_DIMENSION
        || u64::from(width) * u64::from(height) > MAX_DECODED_PIXELS
    {
        return Err(err(format!("wxgf_decode_limit: {width}x{height}")));
    }
    let frame_count = bits.read(16)? as usize + 1;
    let progressive = match version {
        0 => false,
        1 => true,
        _ => bits.read(8)? >= 1,
    };
    let loop_count = bits.read(16)? as u16;
    let has_alpha = bits.read(1)? == 1;
    let alpha_type = if has_alpha {
        Some(bits.read(7)? as u8)
    } else {
        None
    };
    let fixed_duration = bits.read(1)? == 1;
    let fixed_duration_ticks = if fixed_duration {
        Some(bits.read(16)? as u16)
    } else {
        None
    };
    let fixed_disposal = bits.read(1)? == 1;
    let disposal = if fixed_disposal {
        Some(bits.read(2)? as u8)
    } else {
        None
    };
    let palette_len = if bits.read(1)? == 1 {
        let shift = bits.read(4)? as usize;
        if shift > 16 {
            return Err(err("wxgf_invalid: palette exponent out of range"));
        }
        3usize << shift
    } else {
        0
    };

    let mut cursor = Cursor::new(bytes, header_len);
    let mut atoms = Vec::new();
    let mut supported = true;
    let mut unsupported_reason: Option<String> = None;
    if version >= 2 {
        let mut atom_count = 0usize;
        loop {
            if atom_count >= 256 {
                return Err(err("wxgf_partition_limit: too many atoms"));
            }
            let first = *cursor
                .bytes
                .get(cursor.at)
                .ok_or_else(|| err("wxgf_invalid: atom stream truncated"))?;
            if first == 0 {
                // The zero terminator is not consumed: it doubles as the first
                // byte of the first frame record for v2+ files.
                break;
            }
            cursor.take(1)?;
            let id = if first == 0xff {
                cursor.u16()?
            } else {
                u16::from(first)
            };
            let atom_version = cursor.u8()?;
            if atom_version > MAX_VERSION as u8 {
                return Err(err("wxgf_invalid: atom version out of range"));
            }
            let tag = cursor.u8()?;
            let len = match tag {
                0 => cursor.u16()? as usize,
                1 => cursor.i32_len()?,
                other => usize::from(other),
            };
            let (payload_offset, payload_len) = cursor.take(len)?;
            if id == 7 {
                return Err(err("wxgf_invalid: atom 7 rejected by the format"));
            }
            if id == 2 || id == 11 {
                supported = false;
                unsupported_reason = Some("grid-tiled WXGF is not decoded by this reader".into());
            }
            if id == 9 && bytes.get(payload_offset).is_some_and(|mode| *mode != 0) {
                supported = false;
                unsupported_reason = Some("VVC colour stream is not supported (HEVC only)".into());
            }
            atoms.push(WxgfAtom {
                id,
                version: atom_version,
                payload_offset,
                payload_len,
            });
            atom_count += 1;
        }
    } else {
        cursor.take(palette_len)?;
    }

    let mut frames = Vec::with_capacity(frame_count.min(4096));
    let mut alpha_stream = Vec::new();
    let mut color_stream = Vec::new();
    let mut alpha_payloads = 0usize;
    let mut color_payloads = 0usize;
    for _ in 0..frame_count {
        if version >= 2 {
            if cursor.u8()? != 0 {
                return Err(err("wxgf_invalid: frame record must begin with 0"));
            }
            if cursor.u8()? > MAX_VERSION as u8 {
                return Err(err("wxgf_invalid: frame record version out of range"));
            }
            if cursor.u8()? > 3 {
                return Err(err("wxgf_invalid: frame record state out of range"));
            }
            match cursor.u16()? {
                0 => {
                    cursor.take(4)?;
                }
                1 => {
                    cursor.take(8)?;
                }
                _ => {}
            }
        }
        let duration_ticks = if !fixed_duration {
            Some(cursor.u16()?)
        } else {
            fixed_duration_ticks
        };
        let frame_disposal = if !fixed_disposal {
            Some(cursor.u8()?)
        } else {
            disposal
        };
        let alpha = if has_alpha {
            let range = cursor.payload()?;
            if range.1 > range.0 {
                alpha_payloads += 1;
                alpha_stream.extend_from_slice(&bytes[range.0..range.1]);
                Some(range)
            } else {
                None
            }
        } else {
            None
        };
        if version >= 2 && progressive {
            cursor.take(1)?;
        }
        let color = cursor.payload()?;
        if color.1 > color.0 {
            color_payloads += 1;
            color_stream.extend_from_slice(&bytes[color.0..color.1]);
        }
        frames.push(WxgfFrame {
            duration_ticks,
            disposal: frame_disposal,
            alpha,
            color,
            alpha_len: alpha.map(|r| r.1 - r.0).unwrap_or(0),
            color_len: color.1 - color.0,
        });
    }
    if let Some(first) = frames.first() {
        if first.color_len == 0 {
            return Err(err("wxgf_partition_missing: first colour payload is empty"));
        }
    }
    let durations: Option<Vec<u16>> = frames
        .iter()
        .map(|frame| frame.duration_ticks)
        .collect();
    let total_duration_ticks = durations
        .as_ref()
        .map(|values| values.iter().map(|v| u64::from(*v)).sum::<u64>());
    let estimated_duration_ms = total_duration_ticks.map(|ticks| ticks * u64::from(DURATION_TICK_MS_ASSUMPTION));
    let estimated_frame_duration_ms = total_duration_ticks.and_then(|ticks| {
        if frame_count == 0 {
            None
        } else {
            Some(((ticks * u64::from(DURATION_TICK_MS_ASSUMPTION)) / frame_count as u64) as u32)
        }
    });
    let trailing_bytes = bytes.len().saturating_sub(cursor.at);
    let info = WxgfInfo {
        format: "WXGF".into(),
        version,
        width,
        height,
        frame_count,
        animated: frame_count > 1,
        progressive,
        loop_count,
        has_alpha,
        alpha_type,
        fixed_duration,
        fixed_duration_ticks,
        fixed_disposal,
        disposal,
        palette_len,
        header_len,
        atoms,
        alpha_payloads,
        color_payloads,
        alpha_bytes: alpha_stream.len(),
        color_bytes: color_stream.len(),
        total_duration_ticks,
        estimated_frame_duration_ms,
        estimated_duration_ms,
        duration_tick_assumption_ms: DURATION_TICK_MS_ASSUMPTION,
        duration_note: "duration is stored as raw ticks; the client tick unit is not verified. Estimated values assume 1 tick = 10 ms.".into(),
        supported,
        unsupported_reason,
        source_bytes: bytes.len(),
    };
    Ok(WxgfDocument {
        info,
        frames,
        alpha_stream,
        color_stream,
        trailing_bytes,
    })
}

pub fn inspect_file(path: &Path) -> Result<WxgfInfo, WxgfError> {
    let bytes = fs::read(path)?;
    Ok(parse(&bytes)?.info)
}

/// Locate a local ffmpeg executable. No network download is attempted.
pub fn find_ffmpeg(explicit: Option<&Path>) -> Result<PathBuf, WxgfError> {
    if let Some(path) = explicit {
        if path.is_file() {
            return Ok(path.to_path_buf());
        }
        return Err(err(format!("wxgf_decoder_unavailable: {}", path.display())));
    }
    if let Some(value) = std::env::var_os("WXGF_FFMPEG") {
        let path = PathBuf::from(value);
        if path.is_file() {
            return Ok(path);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for candidate in [
                dir.join("ffmpeg.exe"),
                dir.join("ffmpeg").join("bin").join("ffmpeg.exe"),
                dir.join("tools").join("ffmpeg").join("bin").join("ffmpeg.exe"),
                dir.join("..").join("tools").join("ffmpeg").join("bin").join("ffmpeg.exe"),
            ] {
                if candidate.is_file() {
                    return Ok(candidate);
                }
            }
        }
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let candidate = PathBuf::from(local)
            .join("Filee")
            .join("engines")
            .join("ffmpeg")
            .join("bin")
            .join("ffmpeg.exe");
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    let path_var = std::env::var_os("PATH").unwrap_or_default();
    for dir in std::env::split_paths(&path_var) {
        for name in ["ffmpeg.exe", "ffmpeg"] {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Ok(candidate);
            }
        }
    }
    Err(err("wxgf_decoder_unavailable: set WXGF_FFMPEG or place ffmpeg.exe next to wxgf-tool / in ./ffmpeg/bin"))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WxgfDecodeResult {
    pub info: WxgfInfo,
    pub output_dir: String,
    pub frames: Vec<String>,
    pub frame_count: usize,
    pub decoder: String,
    pub cached: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CacheManifest {
    pub info: WxgfInfo,
    pub frames: Vec<String>,
    pub frame_count: usize,
    pub decoder: String,
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn list_frames(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .map(|iter| {
            iter.filter_map(|entry| entry.ok())
                .filter_map(|entry| entry.file_name().into_string().ok())
                .filter(|name| name.starts_with("frame_") && name.ends_with(".png"))
                .collect()
        })
        .unwrap_or_default();
    names.sort();
    names
}

/// Decode a WXGF file to RGBA PNG frames. A successful result is cached in
/// `output_dir` (`meta.json` + `frame_001.png`...). Re-running returns the cache
/// unless `force` is set. Input bytes are never written to or changed.
pub fn decode_to_pngs(
    input: &Path,
    output_dir: &Path,
    ffmpeg: Option<&Path>,
    force: bool,
) -> Result<WxgfDecodeResult, WxgfError> {
    let bytes = fs::read(input)?;
    let doc = parse(&bytes)?;
    if !doc.info.supported {
        return Err(err(format!(
            "wxgf_unsupported: {}",
            doc.info.unsupported_reason.clone().unwrap_or_else(|| "unsupported layout".into())
        )));
    }
    if doc.info.frame_count > MAX_DECODE_FRAMES {
        return Err(err(format!(
            "wxgf_decode_limit: {} frames exceeds per-file limit {}",
            doc.info.frame_count, MAX_DECODE_FRAMES
        )));
    }
    let manifest_path = output_dir.join("meta.json");
    if !force && manifest_path.is_file() {
        if let Ok(cached) = fs::read_to_string(&manifest_path)
            .map_err(WxgfError::from)
            .and_then(|text| serde_json::from_str::<CacheManifest>(&text).map_err(WxgfError::from))
        {
            let frames_exist = cached.frames.iter().all(|name| output_dir.join(name).is_file());
            if cached.frame_count == doc.info.frame_count && frames_exist {
                return Ok(WxgfDecodeResult {
                    info: cached.info,
                    output_dir: output_dir.to_string_lossy().into_owned(),
                    frames: cached.frames,
                    frame_count: cached.frame_count,
                    decoder: cached.decoder,
                    cached: true,
                });
            }
        }
    }
    let ffmpeg_path = find_ffmpeg(ffmpeg)?;
    fs::create_dir_all(output_dir)?;
    // Old frames may remain after a previous larger decode; only delete files
    // matching our own frame_*.png pattern inside the requested output folder.
    if force {
        for name in list_frames(output_dir) {
            let _ = fs::remove_file(output_dir.join(name));
        }
    }
    let temp_dir = std::env::temp_dir().join(format!(
        "wxchat-wxgf-{}-{}",
        std::process::id(),
        now_millis()
    ));
    fs::create_dir_all(&temp_dir)?;
    let color_path = temp_dir.join("color.hevc");
    let alpha_path = temp_dir.join("alpha.hevc");
    fs::write(&color_path, &doc.color_stream)?;
    let has_alpha_stream = doc.info.has_alpha && !doc.alpha_stream.is_empty();
    if has_alpha_stream {
        fs::write(&alpha_path, &doc.alpha_stream)?;
    }
    let mut command = Command::new(&ffmpeg_path);
    command.arg("-hide_banner").arg("-loglevel").arg("error").arg("-y");
    if has_alpha_stream {
        command
            .arg("-f").arg("hevc").arg("-i").arg(&alpha_path)
            .arg("-f").arg("hevc").arg("-i").arg(&color_path)
            .arg("-filter_complex").arg("[1:v][0:v]alphamerge")
            .arg("-frames:v").arg(doc.info.frame_count.to_string());
    } else {
        command
            .arg("-f").arg("hevc").arg("-i").arg(&color_path)
            .arg("-frames:v").arg(doc.info.frame_count.to_string());
    }
    let pattern = output_dir.join("frame_%03d.png");
    let output = command
        .arg("-an")
        .arg("-pix_fmt").arg("rgba")
        .arg("-start_number").arg("1")
        .arg(&pattern)
        .output()
        .map_err(|error| err(format!("wxgf_decoder_unavailable: {error}")))?;
    let _ = fs::remove_dir_all(&temp_dir);
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(err(format!(
            "wxgf_decode_failed: ffmpeg exited with {:?}: {}",
            output.status.code(),
            stderr.chars().take(600).collect::<String>()
        )));
    }
    let frames = list_frames(output_dir);
    if frames.len() != doc.info.frame_count {
        return Err(err(format!(
            "wxgf_decode_failed: expected {} frames, produced {} (multi-slice or progressive layout may be unsupported)",
            doc.info.frame_count,
            frames.len()
        )));
    }
    let decoder = format!(
        "rust-wxgf-container + ffmpeg hevc/alphamerge ({})",
        ffmpeg_path.display()
    );
    let frame_count = frames.len();
    let manifest = CacheManifest {
        info: doc.info.clone(),
        frames: frames.clone(),
        frame_count,
        decoder: decoder.clone(),
    };
    fs::write(manifest_path, serde_json::to_string_pretty(&manifest)?)?;
    Ok(WxgfDecodeResult {
        info: doc.info,
        output_dir: output_dir.to_string_lossy().into_owned(),
        frames,
        frame_count,
        decoder,
        cached: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn fixture(name: &str) -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("tests")
            .join("fixtures")
            .join(name)
    }

    #[test]
    fn parses_static_apk_wxgf() {
        let bytes = fs::read(fixture("apk-smile.wxam")).expect("fixture");
        let doc = parse(&bytes).expect("parse");
        assert_eq!(doc.info.version, 2);
        assert_eq!((doc.info.width, doc.info.height), (128, 128));
        assert_eq!(doc.info.frame_count, 1);
        assert!(!doc.info.animated);
        assert!(doc.info.has_alpha);
        assert!(doc.info.supported);
        assert_eq!(doc.frames.len(), 1);
        assert_eq!(doc.color_stream.len(), doc.frames[0].color_len);
        assert_eq!(doc.alpha_stream.len(), doc.frames[0].alpha_len);
        assert!(doc.color_stream.starts_with(&[0, 0, 0, 1]));
        assert!(doc.alpha_stream.starts_with(&[0, 0, 0, 1]));
    }

    #[test]
    fn parses_flower_animation_records_and_streams() {
        let bytes = fs::read(fixture("flower_song.wxam")).expect("fixture");
        let doc = parse(&bytes).expect("parse");
        assert_eq!(doc.info.version, 2);
        assert_eq!((doc.info.width, doc.info.height), (288, 288));
        assert_eq!(doc.info.frame_count, 120);
        assert!(doc.info.animated);
        assert!(doc.info.has_alpha);
        assert!(!doc.info.fixed_duration);
        assert!(!doc.info.progressive);
        assert_eq!(doc.info.loop_count, 0);
        assert_eq!(doc.info.atoms.len(), 1);
        assert_eq!(doc.info.atoms[0].id, 6);
        assert_eq!(doc.frames.len(), 120);
        assert_eq!(doc.frames[0].duration_ticks, Some(2));
        assert_eq!(doc.frames[0].color_len, 2427);
        assert_eq!(doc.frames[0].alpha_len, 2403);
        assert_eq!(doc.frames[1].color_len, 2936);
        assert_eq!(doc.frames[2].color_len, 0);
        assert_eq!(doc.info.alpha_payloads, 61);
        assert_eq!(doc.info.color_payloads, 61);
        assert_eq!(doc.alpha_stream.len(), 65013);
        assert_eq!(doc.color_stream.len(), 192415);
        assert_eq!(doc.info.total_duration_ticks, Some(240));
        assert_eq!(doc.info.estimated_duration_ms, Some(2400));
        assert_eq!(doc.trailing_bytes, 0);
    }

    #[test]
    fn rejects_non_wxgf_and_truncated_buffers() {
        assert!(parse(b"not an image").is_err());
        let bytes = fs::read(fixture("apk-smile.wxam")).expect("fixture");
        assert!(parse(&bytes[..30]).is_err());
    }

    #[test]
    fn ffmpeg_decodes_static_and_animation_if_available() {
        let explicit = std::env::var_os("WXGF_FFMPEG").map(PathBuf::from);
        if find_ffmpeg(explicit.as_deref()).is_err() {
            return;
        }
        let stamp = now_millis();
        let out_static = std::env::temp_dir().join(format!("wxgf-test-static-{}-{stamp}", std::process::id()));
        let result = decode_to_pngs(&fixture("apk-smile.wxam"), &out_static, explicit.as_deref(), true).expect("static decode");
        assert_eq!(result.frame_count, 1);
        assert!(out_static.join("frame_001.png").is_file());
        assert!(!out_static.join("frame_002.png").is_file());
        let cached = decode_to_pngs(&fixture("apk-smile.wxam"), &out_static, explicit.as_deref(), false).expect("cache");
        assert!(cached.cached);
        let out_anim = std::env::temp_dir().join(format!("wxgf-test-flower-{}-{stamp}", std::process::id()));
        let result = decode_to_pngs(&fixture("flower_song.wxam"), &out_anim, explicit.as_deref(), true).expect("animation decode");
        assert_eq!(result.frame_count, 120);
        assert!(out_anim.join("frame_001.png").is_file());
        assert!(out_anim.join("frame_120.png").is_file());
        let meta: CacheManifest = serde_json::from_str(&fs::read_to_string(out_anim.join("meta.json")).unwrap()).unwrap();
        assert_eq!(meta.info.frame_count, 120);
        assert_eq!(meta.frames.len(), 120);
        let _ = fs::remove_dir_all(out_static);
        let _ = fs::remove_dir_all(out_anim);
    }
}
