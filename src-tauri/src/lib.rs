#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

pub mod export;
pub mod project;
pub mod wxgf;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            project::read_project,
            project::write_project,
            export::write_png
        ])
        .run(tauri::generate_context!())
        .expect("failed to start WxChat Studio");
}
