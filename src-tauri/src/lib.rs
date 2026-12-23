pub mod innertube;
pub mod proxy;
pub mod tray;
pub mod updater;
pub mod window;

use tauri::{AppHandle, Builder, Manager, State, WindowEvent};

pub fn open_settings_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

#[tauri::command]
fn open_settings(app: AppHandle) {
    open_settings_window(&app);
}

#[tauri::command]
fn close_settings(app: AppHandle) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.hide();
    }
}

#[tauri::command]
async fn search_music(
    query: String,
    engine: State<'_, innertube::MusicEngine>,
) -> Result<Vec<innertube::TrackMetadata>, String> {
    engine.search_songs(&query).await
}

#[tauri::command]
async fn get_stream_url(
    video_id: String,
    engine: State<'_, innertube::MusicEngine>,
    proxy: State<'_, proxy::ProxyState>,
) -> Result<innertube::StreamPayload, String> {
    let _ = engine.resolve_stream(&video_id, false).await?;
    Ok(innertube::StreamPayload {
        stream_url: format!("http://127.0.0.1:{}/stream/{}", proxy.port, video_id.trim()),
        title: String::new(),
        artist: String::new(),
        thumbnail_url: None,
        duration_secs: None,
    })
}

#[tauri::command]
async fn get_up_next(
    video_id: String,
    engine: State<'_, innertube::MusicEngine>,
) -> Result<Vec<innertube::TrackMetadata>, String> {
    engine.get_up_next(&video_id).await
}

#[tauri::command]
async fn prefetch_track(
    video_id: String,
    engine: State<'_, innertube::MusicEngine>,
) -> Result<(), String> {
    innertube::MusicEngine::validate_video_id(video_id.trim())?;
    engine.prefetch_stream(video_id.trim().to_string());
    Ok(())
}

#[tauri::command]
async fn check_for_updates() -> Result<updater::UpdateInfo, String> {
    updater::check_github_update().await
}

#[tauri::command]
async fn download_and_install_update(
    app: AppHandle,
    download_url: String,
    filename: String,
) -> Result<(), String> {
    updater::download_and_run_installer(app, download_url, filename).await
}

#[tauri::command]
fn update_island_shape(
    window: tauri::WebviewWindow,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    collapsed: bool,
) {
    if let Some(state) = window.try_state::<window::WindowManager>() {
        state.set_rect(
            window::IslandRect { x, y, w, h },
            collapsed,
        );
    }
}

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[tauri::command]
fn get_launch_at_startup() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        let mut cmd = std::process::Command::new("reg");
        cmd.args(["query", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run", "/v", "KitKatMusic"]);
        cmd.creation_flags(0x08000000);
        let output = cmd.output().map_err(|e| e.to_string())?;
        Ok(output.status.success())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(false)
    }
}

#[tauri::command]
fn set_launch_at_startup(enable: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if enable {
            let exe_path = std::env::current_exe().map_err(|e| e.to_string())?;
            let exe_str = format!("\"{}\"", exe_path.to_string_lossy());
            let mut cmd = std::process::Command::new("reg");
            cmd.args([
                "add",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "KitKatMusic",
                "/t",
                "REG_SZ",
                "/d",
                &exe_str,
                "/f",
            ]);
            cmd.creation_flags(0x08000000);
            let status = cmd.status().map_err(|e| e.to_string())?;
            if !status.success() {
                return Err("Failed to enable launch at startup in registry".into());
            }
        } else {
            let mut cmd = std::process::Command::new("reg");
            cmd.args([
                "delete",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "KitKatMusic",
                "/f",
            ]);
            cmd.creation_flags(0x08000000);
            let _ = cmd.status();
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(())
    }
}

pub fn run() {
    let engine = innertube::MusicEngine::new();
    let engine_for_setup = engine.clone();

    Builder::default()
        .manage(window::WindowManager::new())
        .manage(engine)
        .setup(move |app| {
            let handle = app.handle().clone();
            window::setup_window(&handle);
            let _ = tray::build_tray(&handle);

            let proxy_state = tauri::async_runtime::block_on(proxy::start_proxy(engine_for_setup.clone()))
                .expect("failed to start local audio proxy");
            app.manage(proxy_state);
            engine_for_setup.warmup();

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "settings" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            search_music,
            get_stream_url,
            get_up_next,
            prefetch_track,
            update_island_shape,
            open_settings,
            close_settings,
            get_launch_at_startup,
            set_launch_at_startup,
            check_for_updates,
            download_and_install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running KitKat application");
}
