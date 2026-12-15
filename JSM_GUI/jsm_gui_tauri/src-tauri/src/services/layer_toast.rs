//! Layer-switch toast: a small click-through window that says which layer came
//! on or went off -- its icon and name, or (style "icon") only its icon in the
//! layer's colour. Driven from the layer worker (global_chords::publish_layer_stack),
//! not the main window, so it shows while a game has focus and the editor's
//! WebView is throttled. Built like the slot confirmation (slot_toast.rs).
use std::{path::PathBuf, sync::Mutex, time::Duration};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use crate::{runtime, services::config_layers::PreparedLayer};

pub const LABEL: &str = "layer-toast";
const BOTTOM_MARGIN: f64 = 96.0;
/// The page's fade runs a little under this, so a hide never cuts it short.
const SHOW_FOR: Duration = Duration::from_millis(1900);

/// "off", "icon" (the icon alone) or "full" (icon and name). `held`: also for a
/// layer that is only ever held (a grip-held layer would otherwise toast on
/// every squeeze).
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    #[serde(default = "default_style")]
    pub style: String,
    #[serde(default)]
    pub held: bool,
}
fn default_style() -> String { "full".into() }
impl Default for Settings { fn default() -> Self { Self { style: default_style(), held: false } } }

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Payload { revision: u64, name: String, icon: String, hue: usize, on: bool, style: String }

struct State { revision: u64, ready: bool, pending: Option<Payload> }
static STATE: Mutex<State> = Mutex::new(State { revision: 0, ready: false, pending: None });
static SETTINGS: Mutex<Option<Settings>> = Mutex::new(None);

fn file(app: &AppHandle) -> Result<PathBuf, String> { Ok(runtime::app_data_dir(app)?.join("layer-toast.json")) }

pub fn initialize(app: &AppHandle) {
    let settings = file(app).ok()
        .and_then(|path| std::fs::read_to_string(path).ok())
        .and_then(|text| serde_json::from_str::<Settings>(&text).ok())
        .filter(|settings| valid(settings))
        .unwrap_or_default();
    if let Ok(mut current) = SETTINGS.lock() { *current = Some(settings); }
}
fn valid(settings: &Settings) -> bool { matches!(settings.style.as_str(), "off" | "icon" | "full") }
pub fn get() -> Settings { SETTINGS.lock().ok().and_then(|settings| settings.clone()).unwrap_or_default() }
pub fn set(app: &AppHandle, settings: Settings) -> Result<Settings, String> {
    if !valid(&settings) { return Err(format!("Unknown toast style {}", settings.style)); }
    runtime::write_file_atomically(file(app)?, serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?)?;
    *SETTINGS.lock().map_err(|_| "Toast settings are unavailable")? = Some(settings.clone());
    Ok(settings)
}

/// Only held, never applied or toggled: a momentary layer.
fn hold_only(layer: &PreparedLayer) -> bool { !layer.holds.is_empty() && layer.applies.is_empty() && layer.toggles.is_empty() }
fn size(style: &str) -> (f64, f64) { if style == "icon" { (96.0, 96.0) } else { (340.0, 92.0) } }

fn ensure(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    if let Some(window) = app.get_webview_window(LABEL) { return Ok(window); }
    let (width, height) = size("full");
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("layertoast.html".into()))
        .title("JSM Evolved Layer").transparent(true).decorations(false)
        .always_on_top(true).skip_taskbar(true).resizable(false).shadow(false)
        .focused(false).focusable(false).visible(false).inner_size(width, height)
        .build().map_err(|error| error.to_string())?;
    let _ = window.set_ignore_cursor_events(true);
    Ok(window)
}

fn present(app: &AppHandle, payload: &Payload) {
    let Some(window) = app.get_webview_window(LABEL) else { return };
    if let Some(monitor) = super::overlay::target_monitor(app, &window) {
        let (width, height) = size(&payload.style);
        let scale = monitor.scale_factor(); let area = monitor.work_area();
        let width = (width * scale).round() as u32; let height = (height * scale).round() as u32;
        let margin = (BOTTOM_MARGIN * scale).round() as i32;
        // Bottom centre: clear of the slot confirmation (bottom right) and the
        // calibration HUD (top centre).
        let position = tauri::PhysicalPosition::new(
            area.position.x + ((area.size.width as i32 - width as i32) / 2).max(0),
            area.position.y + (area.size.height as i32 - height as i32 - margin).max(0));
        let _ = window.set_position(position);
        let _ = window.set_size(tauri::PhysicalSize::new(width, height));
        let _ = window.set_position(position);
    }
    let _ = app.emit_to(LABEL, "layer-toast", payload);
    let _ = window.show(); let _ = window.set_ignore_cursor_events(true);
    super::overlay::refresh_stacking(app);
    let app = app.clone(); let revision = payload.revision;
    std::thread::spawn(move || {
        std::thread::sleep(SHOW_FOR);
        let owner = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Ok(mut state) = STATE.lock() {
                // A newer switch owns the window; an older timeout cannot hide it.
                if state.revision == revision {
                    state.pending = None;
                    if let Some(window) = owner.get_webview_window(LABEL) { let _ = window.hide(); }
                }
            }
        });
    });
}

/// `layer` came on (`on`) or went off. `slot` is its place in the profile's
/// list, which picks its colour as the editor does (layerSlotOf).
pub fn notify(app: &AppHandle, layer: &PreparedLayer, on: bool) {
    let settings = get();
    if settings.style == "off" || (hold_only(layer) && !settings.held) { return; }
    let (name, icon, hue) = (layer.name.clone(), layer.icon.clone(), layer.slot % 6 + 1);
    let owner = app.clone();
    let _ = app.run_on_main_thread(move || {
        let payload = {
            let Ok(mut state) = STATE.lock() else { return };
            state.revision = state.revision.wrapping_add(1);
            let payload = Payload { revision: state.revision, name, icon, hue, on, style: settings.style };
            state.pending = Some(payload.clone()); payload
        };
        if let Err(error) = ensure(&owner) { eprintln!("Layer toast: {error}"); return; }
        if STATE.lock().is_ok_and(|state| state.ready) { present(&owner, &payload); }
    });
}

/// Called after the WebView subscribes: the first switch cannot lose its event.
pub fn ready(app: &AppHandle) -> Option<Payload> {
    let payload = { let mut state = STATE.lock().ok()?; state.ready = true; state.pending.clone() };
    if let Some(payload) = payload.as_ref() { present(app, payload); }
    payload
}

#[cfg(test)]
mod tests {
    use super::*;
    fn layer(holds: &[&str], toggles: &[&str]) -> PreparedLayer {
        PreparedLayer { holds: holds.iter().map(|s| s.to_string()).collect(), toggles: toggles.iter().map(|s| s.to_string()).collect(), ..Default::default() }
    }
    #[test]
    fn only_purely_held_layers_count_as_held() {
        assert!(hold_only(&layer(&["MISC5"], &[])));
        assert!(!hold_only(&layer(&["MISC5"], &["RSR"])), "a layer you can also toggle is a switch worth showing");
        assert!(!hold_only(&layer(&[], &["!MISC6,RSR"])));
    }
    #[test]
    fn settings_default_to_icon_and_name_without_held_layers() {
        assert_eq!(Settings::default(), Settings { style: "full".into(), held: false });
        let read: Settings = serde_json::from_str("{}").unwrap();
        assert_eq!(read, Settings::default());
        assert!(!valid(&Settings { style: "loud".into(), held: false }));
    }
}
