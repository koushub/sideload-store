pub mod commands;
pub mod downloader;
pub mod filter;
pub mod github;
pub mod models;
pub mod storage;

use commands::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .setup(|app| {
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let _ = downloader::cleanup_orphan_part_files(&handle, None);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::search_or_resolve_repos,
            commands::get_repo_releases,
            commands::list_tracked_apps,
            commands::add_tracked_app,
            commands::remove_tracked_app,
            commands::check_all_updates,
            commands::download_asset,
            commands::cancel_download,
            commands::get_active_downloads,
            commands::clear_finished_downloads,
            commands::scan_local_downloads,
            commands::ensure_download_folder,
            commands::start_github_device_flow,
            commands::poll_github_device_token,
            commands::cancel_github_device_flow,
            commands::get_github_user,
            commands::get_repo_readme,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
