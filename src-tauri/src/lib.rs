#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

pub mod export;
pub mod project;
pub mod storage;
pub mod wxgf;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // Keep projects, exports and the WebView2 cache in one discoverable
            // directory next to the executable (with a safe per-user fallback).
            let exe_dir = std::env::current_exe()?
                .parent()
                .map(|parent| parent.to_path_buf())
                .ok_or_else(|| std::io::Error::other("无法确定程序所在目录"))?;
            let fallback_dir = app.path().local_data_dir()?;
            let override_dir = std::env::var_os("WXCHAT_STUDIO_DATA_DIR").map(std::path::PathBuf::from);
            let layout = storage::init_storage(&exe_dir, &fallback_dir, override_dir)?;
            let runtime_dir = layout.runtime_dir.clone();
            app.manage(layout);

            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("微聊工坊 · iOS 微信聊天模拟生成器")
                .inner_size(1480.0, 940.0)
                .min_inner_size(1200.0, 760.0)
                .center()
                .resizable(true)
                .data_directory(runtime_dir)
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            project::read_project,
            project::write_project,
            export::write_png,
            storage::storage_info,
            storage::allocate_project_path
        ])
        .run(tauri::generate_context!())
        .expect("failed to start WxChat Studio");
}
