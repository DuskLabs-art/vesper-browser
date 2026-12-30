use crate::native_tabs::{now_ms, NativeDownload, DOWNLOAD_DIRECTORY, DOWNLOAD_SEQUENCE};
use std::{cell::RefCell, collections::HashMap, path::{Path, PathBuf}, sync::{atomic::Ordering, mpsc}};
use tauri::{AppHandle, Emitter, Manager, webview::PlatformWebview};
use webview2_com::{
    Microsoft::Web::WebView2::Win32::*,
    BytesReceivedChangedEventHandler, DownloadStartingEventHandler, StateChangedEventHandler,
    take_pwstr,
};
use windows::core::{HSTRING, Interface, PWSTR};

struct Transfer {
    operation: ICoreWebView2DownloadOperation,
    item: NativeDownload,
    bytes_token: i64,
    state_token: i64,
}

// WebView2 operations belong to the UI thread.
thread_local! {
    static TRANSFERS: RefCell<HashMap<String, Transfer>> = RefCell::new(HashMap::new());
}

fn destination(app: &AppHandle, suggested: &Path) -> PathBuf {
    let directory = DOWNLOAD_DIRECTORY.lock().ok().and_then(|p| p.clone())
        .or_else(|| app.path().download_dir().ok())
        .unwrap_or_else(|| suggested.parent().unwrap_or(Path::new(".")).to_path_buf());
    let file = suggested.file_name().unwrap_or_default();
    let mut path = directory.join(file);
    let mut suffix = 1;
    while path.exists() {
        let name = Path::new(file);
        let stem = name.file_stem().unwrap_or_default().to_string_lossy();
        let extension = name.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
        path = directory.join(format!("{stem} ({suffix}){extension}"));
        suffix += 1;
    }
    path
}

fn update(app: &AppHandle, id: &str, state_changed: bool) {
    let result = TRANSFERS.with(|transfers| {
        let mut transfers = transfers.borrow_mut();
        let transfer = transfers.get_mut(id)?;
        unsafe {
            let mut received = 0;
            let mut total = 0;
            let _ = transfer.operation.BytesReceived(&mut received);
            let _ = transfer.operation.TotalBytesToReceive(&mut total);
            transfer.item.received_bytes = received.max(0) as u64;
            transfer.item.total_bytes = total.max(0) as u64;
            if state_changed {
                let mut state = COREWEBVIEW2_DOWNLOAD_STATE::default();
                if transfer.operation.State(&mut state).is_ok() {
                    if state == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED {
                        transfer.item.state = "completed".into();
                    } else if state == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED
                        && transfer.item.state != "paused" && transfer.item.state != "cancelled" {
                        transfer.item.state = "interrupted".into();
                    }
                }
            }
        }
        let terminal = matches!(transfer.item.state.as_str(), "completed" | "cancelled" | "interrupted");
        if terminal { transfer.item.completed_at = Some(now_ms()); }
        Some((transfer.item.clone(), terminal))
    });
    if let Some((item, terminal)) = result {
        let _ = app.emit_to("main", if terminal { "native-download-done" } else { "native-download-progress" }, item);
        if terminal {
            let transfer = TRANSFERS.with(|transfers| transfers.borrow_mut().remove(id));
            if let Some(transfer) = transfer {
                unsafe {
                    let _ = transfer.operation.remove_BytesReceivedChanged(transfer.bytes_token);
                    let _ = transfer.operation.remove_StateChanged(transfer.state_token);
                }
            }
        }
    }
}

pub fn install(platform: PlatformWebview, app: AppHandle) -> windows::core::Result<()> {
    unsafe {
        use webview2_com::AcceleratorKeyPressedEventHandler;
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, VK_CONTROL, VK_SHIFT, VK_MENU};
        let shortcuts_app = app.clone();
        platform.controller().add_AcceleratorKeyPressed(
            &AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()); };
                let mut kind = COREWEBVIEW2_KEY_EVENT_KIND::default();
                args.KeyEventKind(&mut kind)?;
                if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && kind != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN {
                    return Ok(());
                }
                let mut vk = 0;
                args.VirtualKey(&mut vk)?;
                let ctrl = GetKeyState(VK_CONTROL.0 as i32) < 0;
                let shift = GetKeyState(VK_SHIFT.0 as i32) < 0;
                let alt = GetKeyState(VK_MENU.0 as i32) < 0;
                let key = if ctrl && !alt {
                    match vk {
                        70 => Some("f"), 76 => Some("l"), 84 => Some("t"), 87 => Some("w"),
                        66 => Some("b"), 68 => Some("d"), 72 => Some("h"), 75 => Some("k"),
                        9 => Some("Tab"), 188 => Some(","), 65 if shift => Some("a"),
                        74 => Some("j"), 82 => Some("r"), 48 => Some("0"),
                        187 => Some("+"), 189 => Some("-"), 107 => Some("+"), 109 => Some("-"),
                        _ => None,
                    }
                } else if alt && !ctrl {
                    match vk { 37 => Some("ArrowLeft"), 39 => Some("ArrowRight"), _ => None }
                } else { None };
                if let Some(key) = key {
                    args.SetHandled(true)?;
                    if matches!(key, "f" | "l" | "k" | "j" | ",") {
                        if let Some(main) = shortcuts_app.get_webview("main") {
                            let _ = main.set_focus();
                        }
                    }
                    let _ = shortcuts_app.emit_to("main", "native-shortcut", serde_json::json!({
                        "key": key, "ctrlKey": ctrl, "shiftKey": shift, "altKey": alt
                    }));
                }
                Ok(())
            })),
            &mut 0,
        )?;
        let core: ICoreWebView2_4 = platform.controller().CoreWebView2()?.cast()?;
        core.add_DownloadStarting(
            &DownloadStartingEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()); };
                let operation = args.DownloadOperation()?;
                let mut uri = PWSTR::null();
                operation.Uri(&mut uri)?;
                let url = take_pwstr(uri);
                let mut path = PWSTR::null();
                args.ResultFilePath(&mut path)?;
                let path = destination(&app, Path::new(&take_pwstr(path)));
                args.SetResultFilePath(&HSTRING::from(path.as_path()))?;
                args.SetHandled(true)?;
                let id = format!("rust-download-{}-{}", now_ms(), DOWNLOAD_SEQUENCE.fetch_add(1, Ordering::Relaxed));
                let item = NativeDownload {
                    id: id.clone(), file_name: path.file_name().unwrap_or_default().to_string_lossy().into_owned(),
                    url, total_bytes: 0, received_bytes: 0, state: "progressing".into(),
                    save_path: path.to_string_lossy().into_owned(), start_time: now_ms(), completed_at: None,
                };
                let bytes_app = app.clone();
                let bytes_id = id.clone();
                let state_app = app.clone();
                let state_id = id.clone();
                let mut bytes_token = 0;
                let mut state_token = 0;
                operation.add_BytesReceivedChanged(
                    &BytesReceivedChangedEventHandler::create(Box::new(move |_, _| {
                        update(&bytes_app, &bytes_id, false);
                        Ok(())
                    })), &mut bytes_token,
                )?;
                operation.add_StateChanged(
                    &StateChangedEventHandler::create(Box::new(move |_, _| {
                        update(&state_app, &state_id, true);
                        Ok(())
                    })), &mut state_token,
                )?;
                TRANSFERS.with(|transfers| transfers.borrow_mut().insert(id, Transfer {
                    operation, item: item.clone(), bytes_token, state_token,
                }));
                let _ = app.emit_to("main", "native-download-started", item);
                Ok(())
            })),
            &mut 0,
        )?;
    }
    Ok(())
}

fn control(app: &AppHandle, id: &str, action: &str) -> Result<(), String> {
    let operation = TRANSFERS.with(|transfers| {
        let mut transfers = transfers.borrow_mut();
        let transfer = transfers.get_mut(id).ok_or("Download is no longer active")?;
        let state = match action {
            "pause" => "paused",
            "resume" => "progressing",
            "cancel" => "cancelled",
            _ => return Err("Unknown download action"),
        };
        transfer.item.state = state.into();
        Ok(transfer.operation.clone())
    }).map_err(str::to_string)?;
    let result = unsafe {
        match action {
            "pause" => operation.Pause(),
            "resume" => operation.Resume(),
            _ => operation.Cancel(),
        }
    };
    if let Err(error) = result {
        TRANSFERS.with(|transfers| {
            if let Some(transfer) = transfers.borrow_mut().get_mut(id) {
                transfer.item.state = if action == "resume" { "paused" } else { "progressing" }.into();
            }
        });
        return Err(error.to_string());
    }
    update(app, id, action == "cancel");
    Ok(())
}

#[tauri::command]
pub async fn native_download_control(app: AppHandle, id: String, action: String) -> Result<(), String> {
    let (tx, rx) = mpsc::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || { let _ = tx.send(control(&handle, &id, &action)); })
        .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || rx.recv().map_err(|e| e.to_string())?)
        .await.map_err(|e| e.to_string())?
}
