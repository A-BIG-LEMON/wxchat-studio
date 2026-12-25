//! Command-line entry point for the WXGF container reader.
//!
//! Usage:
//!   wxgf-tool probe <input>
//!   wxgf-tool decode <input> <output-dir> [--ffmpeg <exe>] [--force]
//!   wxgf-tool batch <input-dir> <output-root> [--ffmpeg <exe>] [--force]

use std::fs;
use std::path::{Path, PathBuf};
use wxchat_studio_lib::wxgf;

fn usage() -> ! {
    eprintln!("wxgf-tool probe <input>\nwxgf-tool decode <input> <output-dir> [--ffmpeg <exe>] [--force]\nwxgf-tool batch <input-dir> <output-root> [--ffmpeg <exe>] [--force]");
    std::process::exit(2);
}

fn main() {
    if let Err(error) = run() {
        eprintln!("ERROR: {error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.is_empty() {
        usage();
    }
    let command = args[0].as_str();
    let mut ffmpeg: Option<PathBuf> = None;
    let mut force = false;
    let mut positional: Vec<&str> = Vec::new();
    let mut index = 1;
    while index < args.len() {
        match args[index].as_str() {
            "--force" => force = true,
            "--ffmpeg" => {
                index += 1;
                if index >= args.len() {
                    usage();
                }
                ffmpeg = Some(PathBuf::from(&args[index]));
            }
            value if value.starts_with("--") => usage(),
            value => positional.push(value),
        }
        index += 1;
    }
    match command {
        "probe" => {
            let input = Path::new(*positional.first().ok_or("missing <input>")?);
            let info = wxgf::inspect_file(input).map_err(|e| e.to_string())?;
            println!("{}", serde_json::to_string_pretty(&info).map_err(|e| e.to_string())?);
        }
        "decode" => {
            if positional.len() != 2 {
                usage();
            }
            let result = wxgf::decode_to_pngs(
                Path::new(positional[0]),
                Path::new(positional[1]),
                ffmpeg.as_deref(),
                force,
            )
            .map_err(|e| e.to_string())?;
            println!("{}", serde_json::to_string_pretty(&result).map_err(|e| e.to_string())?);
        }
        "batch" => {
            if positional.len() != 2 {
                usage();
            }
            let input_dir = Path::new(positional[0]);
            let output_root = Path::new(positional[1]);
            fs::create_dir_all(output_root).map_err(|e| e.to_string())?;
            let mut inputs: Vec<PathBuf> = fs::read_dir(input_dir)
                .map_err(|e| e.to_string())?
                .filter_map(|entry| entry.ok().map(|e| e.path()))
                .filter(|path| {
                    path.is_file()
                        && path
                            .extension()
                            .and_then(|ext| ext.to_str())
                            .map(|ext| matches!(ext.to_ascii_lowercase().as_str(), "wxgf" | "wxam"))
                            .unwrap_or(false)
                })
                .collect();
            inputs.sort();
            let mut ok = 0usize;
            let mut failed: Vec<serde_json::Value> = Vec::new();
            for input in &inputs {
                let stem = input.file_stem().and_then(|s| s.to_str()).unwrap_or("asset");
                let out_dir = output_root.join(stem);
                match wxgf::decode_to_pngs(input, &out_dir, ffmpeg.as_deref(), force) {
                    Ok(result) => {
                        ok += 1;
                        println!("OK {stem}: {} frame(s)", result.frame_count);
                    }
                    Err(error) => {
                        eprintln!("FAIL {stem}: {error}");
                        failed.push(serde_json::json!({"file": stem, "error": error.to_string()}));
                    }
                }
            }
            let summary = serde_json::json!({"total": inputs.len(), "ok": ok, "failed": failed});
            fs::write(
                output_root.join("batch-summary.json"),
                serde_json::to_string_pretty(&summary).map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())?;
            println!("{}", serde_json::to_string_pretty(&summary).map_err(|e| e.to_string())?);
            if !summary["failed"].as_array().map(|a| a.is_empty()).unwrap_or(false) {
                std::process::exit(3);
            }
        }
        _ => usage(),
    }
    Ok(())
}
