use serde::Serialize;
use std::{path::PathBuf, sync::{Mutex, atomic::AtomicU64}, time::{SystemTime, UNIX_EPOCH}};
#[cfg(not(windows))]
use std::{collections::{HashMap, VecDeque}, sync::atomic::Ordering};
use tauri::{
    webview::WebviewBuilder, AppHandle, Emitter, LogicalPosition, LogicalSize, Manager,
    WebviewUrl,
};
#[cfg(not(windows))]
use tauri::webview::DownloadEvent;

pub(crate) static DOWNLOAD_SEQUENCE: AtomicU64 = AtomicU64::new(0);
pub(crate) static DOWNLOAD_DIRECTORY: Mutex<Option<PathBuf>> = Mutex::new(None);

#[tauri::command]
pub fn native_download_directory(path: String) -> Result<(), String> {
    let path = PathBuf::from(path);
    if !path.is_absolute() || !path.is_dir() {
        return Err("Choose an existing absolute download folder".into());
    }
    *DOWNLOAD_DIRECTORY.lock().map_err(|e| e.to_string())? = Some(path);
    Ok(())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NativeDownload {
    pub(crate) id: String,
    pub(crate) file_name: String,
    pub(crate) url: String,
    pub(crate) total_bytes: u64,
    pub(crate) received_bytes: u64,
    pub(crate) state: String,
    pub(crate) save_path: String,
    pub(crate) start_time: u128,
    pub(crate) completed_at: Option<u128>,
}

pub(crate) fn now_ms() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis()
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TabEvent {
    tab_id: String,
    url: String,
    title: Option<String>,
    loading: Option<bool>,
}

fn label(id: &str) -> Result<String, String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err("Invalid tab ID".into());
    }
    Ok(format!("native-tab-{id}"))
}

fn page_url(value: &str) -> Result<tauri::Url, String> {
    let url = value.parse::<tauri::Url>().map_err(|e| e.to_string())?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("Only web addresses can be opened in a tab".into());
    }
    Ok(url)
}

#[tauri::command]
pub async fn native_tab_open(
    app: AppHandle, tab_id: String, url: String, x: f64, y: f64, width: f64, height: f64,
) -> Result<(), String> {
    let name = label(&tab_id)?;
    let url = page_url(&url)?;
    if let Some(view) = app.get_webview(&name) {
        if view.url().map_err(|e| e.to_string())? != url {
            view.navigate(url).map_err(|e| e.to_string())?;
        }
        view.set_position(LogicalPosition::new(x, y)).map_err(|e| e.to_string())?;
        view.set_size(LogicalSize::new(width.max(1.0), height.max(1.0))).map_err(|e| e.to_string())?;
        return view.show().map_err(|e| e.to_string());
    }
    let window = app.get_window("main").ok_or("Main window is unavailable")?;
    let load_id = tab_id.clone();
    let title_id = tab_id.clone();
    let builder = WebviewBuilder::new(name, WebviewUrl::External(url));
    #[cfg(not(windows))]
    let builder = {
    let downloads = Mutex::new(HashMap::<String, VecDeque<NativeDownload>>::new());
    builder.on_download(move |view, event| {
            match event {
                DownloadEvent::Requested { url, destination } => {
                    let directory = DOWNLOAD_DIRECTORY.lock().ok().and_then(|path| path.clone())
                        .or_else(|| view.app_handle().path().download_dir().ok());
                    if let Some(directory) = directory {
                        let file = destination.file_name().map(|s| s.to_os_string()).unwrap_or_else(|| "download".into());
                        let mut path = directory.join(&file);
                        let mut suffix = 1;
                        while path.exists() {
                            let name = std::path::Path::new(&file);
                            let stem = name.file_stem().unwrap_or_default().to_string_lossy();
                            let ext = name.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
                            path = directory.join(format!("{stem} ({suffix}){ext}"));
                            suffix += 1;
                        }
                        *destination = path;
                    }
                    let item = NativeDownload {
                        id: format!("rust-download-{}-{}", now_ms(), DOWNLOAD_SEQUENCE.fetch_add(1, Ordering::Relaxed)),
                        file_name: destination.file_name().unwrap_or_default().to_string_lossy().into_owned(),
                        url: url.to_string(), total_bytes: 0, received_bytes: 0,
                        state: "progressing".into(), save_path: destination.to_string_lossy().into_owned(),
                        start_time: now_ms(), completed_at: None,
                    };
                    if let Ok(mut pending) = downloads.lock() {
                        pending.entry(url.to_string()).or_default().push_back(item.clone());
                    }
                    let _ = view.app_handle().emit_to("main", "native-download-started", item);
                }
                DownloadEvent::Finished { url, path, success } => {
                    let item = downloads.lock().ok().and_then(|mut pending| pending.get_mut(&url.to_string()).and_then(|items| items.pop_front()));
                    if let Some(mut item) = item {
                        item.state = if success { "completed" } else { "interrupted" }.into();
                        item.completed_at = Some(now_ms());
                        if let Some(path) = path {
                            item.save_path = path.to_string_lossy().into_owned();
                            if let Ok(metadata) = std::fs::metadata(path) {
                                item.total_bytes = metadata.len();
                                item.received_bytes = metadata.len();
                            }
                        }
                        let _ = view.app_handle().emit_to("main", "native-download-done", item);
                    }
                }
                _ => {}
            }
            true
        })
    };
    let builder = builder.on_page_load(move |view, payload| {
            let _ = view.app_handle().emit_to("main", "native-tab-load", TabEvent {
                tab_id: load_id.clone(),
                url: payload.url().to_string(),
                title: None,
                loading: Some(matches!(payload.event(), tauri::webview::PageLoadEvent::Started)),
            });
        })
        .on_document_title_changed(move |view, title| {
            let url = view.url().map(|u| u.to_string()).unwrap_or_default();
            let _ = view.app_handle().emit_to("main", "native-tab-title", TabEvent {
                tab_id: title_id.clone(), url, title: Some(title), loading: None,
            });
        });
    window.add_child(builder, LogicalPosition::new(x, y), LogicalSize::new(width.max(1.0), height.max(1.0)))
        .map_err(|e| e.to_string())?;
    #[cfg(windows)]
    if let Some(view) = app.get_webview(&label(&tab_id)?) {
        let handle = app.clone();
        let _ = view.with_webview(move |platform| {
            if let Err(error) = crate::windows_downloads::install(platform, handle) {
                log::error!("Download integration: {error}");
            }
        });
    }
    Ok(())
}

#[tauri::command]
pub fn native_tab_visibility(app: AppHandle, tab_id: String, visible: bool) -> Result<(), String> {
    if let Some(view) = app.get_webview(&label(&tab_id)?) {
        if visible { view.show() } else { view.hide() }.map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn native_tab_bounds(app: AppHandle, tab_id: String, x: f64, y: f64, width: f64, height: f64) -> Result<(), String> {
    if let Some(view) = app.get_webview(&label(&tab_id)?) {
        view.set_position(LogicalPosition::new(x, y)).map_err(|e| e.to_string())?;
        view.set_size(LogicalSize::new(width.max(1.0), height.max(1.0))).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn native_tab_close(app: AppHandle, tab_id: String) -> Result<(), String> {
    if let Some(view) = app.get_webview(&label(&tab_id)?) {
        view.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn native_tab_action(app: AppHandle, tab_id: String, action: String) -> Result<(), String> {
    let script = match action.as_str() {
        "back" => "history.back()",
        "forward" => "history.forward()",
        "reload" => "location.reload()",
        "stop" => "window.stop()",
        _ => return Err("Unknown tab action".into()),
    };
    if let Some(view) = app.get_webview(&label(&tab_id)?) {
        view.eval(script).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn native_tab_zoom(app: AppHandle, tab_id: String, factor: f64) -> Result<(), String> {
    if let Some(view) = app.get_webview(&label(&tab_id)?) {
        view.set_zoom(factor.clamp(0.5, 3.0)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn native_tab_audible(app: AppHandle, tab_id: String) -> Result<bool, String> {
    #[cfg(windows)]
    {
        use std::sync::mpsc;
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_8;
        use windows::core::Interface;
        let view = app.get_webview(&label(&tab_id)?).ok_or("Tab is unavailable")?;
        let (tx, rx) = mpsc::channel();
        view.with_webview(move |platform| {
            let result = unsafe {
                platform.controller().CoreWebView2()
                    .and_then(|core| core.cast::<ICoreWebView2_8>())
                    .and_then(|core| {
                        let mut playing = windows::core::BOOL::default();
                        core.IsDocumentPlayingAudio(&mut playing)?;
                        Ok(playing.as_bool())
                    })
            }.map_err(|e| e.to_string());
            let _ = tx.send(result);
        }).map_err(|e| e.to_string())?;
        return tauri::async_runtime::spawn_blocking(move || rx.recv().map_err(|e| e.to_string())?)
            .await.map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    { let _ = (app, tab_id); Err("Audio indicators are unavailable on this platform".into()) }
}

#[tauri::command]
pub async fn native_tab_mute(app: AppHandle, tab_id: String, muted: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::sync::mpsc;
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_8;
        use windows::core::Interface;
        let view = app.get_webview(&label(&tab_id)?).ok_or("Tab is unavailable")?;
        let (tx, rx) = mpsc::channel();
        view.with_webview(move |platform| {
            let result = unsafe {
                platform.controller().CoreWebView2()
                    .and_then(|core| core.cast::<ICoreWebView2_8>())
                    .and_then(|core| core.SetIsMuted(muted))
            }.map_err(|e| e.to_string());
            let _ = tx.send(result);
        }).map_err(|e| e.to_string())?;
        return tauri::async_runtime::spawn_blocking(move || rx.recv().map_err(|e| e.to_string())?)
            .await.map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    { let _ = (app, tab_id, muted); Err("Audio controls are unavailable on this platform".into()) }
}

#[tauri::command]
pub async fn native_tab_pip(app: AppHandle, tab_id: String) -> Result<String, String> {
    let view = app.get_webview(&label(&tab_id)?).ok_or("Tab is unavailable")?;
    view.eval(r#"
        window.__vesperPipResult = 'pending';
        (async () => {
          try {
            if (document.pictureInPictureElement) {
              await document.exitPictureInPicture();
              window.__vesperPipResult = 'Picture-in-picture closed.';
              return;
            }
            if (!document.pictureInPictureEnabled) {
              window.__vesperPipResult = 'Picture-in-picture is unavailable on this page.';
              return;
            }
            const videos = [...document.querySelectorAll('video')]
              .filter(v => v.readyState >= 2 && !v.disablePictureInPicture)
              .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight);
            if (!videos.length) {
              window.__vesperPipResult = 'No compatible video is ready on this page.';
              return;
            }
            await videos[0].requestPictureInPicture();
            window.__vesperPipResult = 'Picture-in-picture opened.';
          } catch {
            window.__vesperPipResult = 'This page could not open picture-in-picture. Try the video’s own controls.';
          }
        })();
    "#).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        use std::{sync::mpsc, thread, time::Duration};
        for _ in 0..30 {
            thread::sleep(Duration::from_millis(100));
            let (tx, rx) = mpsc::channel();
            view.eval_with_callback("window.__vesperPipResult || 'Unavailable'".to_string(), move |result| {
                let _ = tx.send(result);
            }).map_err(|e| e.to_string())?;
            let result = rx.recv_timeout(Duration::from_secs(2)).map_err(|e| e.to_string())?;
            let message: String = serde_json::from_str(&result).map_err(|e| e.to_string())?;
            if message != "pending" {
                let _ = view.eval("delete window.__vesperPipResult");
                return Ok(message);
            }
        }
        Ok("Picture-in-picture did not respond.".to_string())
    }).await.map_err(|e| e.to_string())?
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct FindResult {
    tab_id: String,
    found: bool,
}

#[tauri::command]
pub fn native_tab_find(app: AppHandle, tab_id: String, query: String, backwards: bool) -> Result<(), String> {
    if let Some(view) = app.get_webview(&label(&tab_id)?) {
        let script = if query.is_empty() {
            "window.getSelection()?.removeAllRanges(); false".to_string()
        } else {
            let query = serde_json::to_string(&query).map_err(|e| e.to_string())?;
            format!("Boolean(window.find({query}, false, {backwards}, true))")
        };
        view.eval_with_callback(script, move |result| {
            let _ = app.emit_to("main", "native-tab-find", FindResult {
                tab_id: tab_id.clone(), found: result == "true",
            });
        }).map_err(|e| e.to_string())?;
    }
    Ok(())
}
