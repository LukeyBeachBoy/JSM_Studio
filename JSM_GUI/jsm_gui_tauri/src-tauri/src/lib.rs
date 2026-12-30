mod commands;
mod runtime;
mod services;

use tauri::{Manager, RunEvent, WindowEvent};

use services::{app_state::AppState, hidhide, input_debug, jsm_process, telemetry};

/// True when this invocation came from Windows startup rather than a
/// person opening the app. See `autostart.rs` and the setup hook below.
fn launched_at_autostart<I: IntoIterator<Item = String>>(arguments: I) -> bool {
    arguments.into_iter().any(|argument| argument == "--autostart")
}

/// Whether the window opens at launch: always for a person opening the app;
/// for Windows startup only when Start in the tray is off.
fn show_window_at_launch<I: IntoIterator<Item = String>>(arguments: I, start_in_tray: bool) -> bool {
    !launched_at_autostart(arguments) || !start_in_tray
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    // Before identity/icon files, the single-instance lock, WebViews, settings
    // initialization or the mapper: all of them must use the normal user view.
    match services::storage_context::normalize_launch(&context.config().identifier) {
        Ok(true) => return,
        Ok(false) => {},
        Err(error) => { services::storage_context::report_startup_error(&error); return; }
    }
    if let Err(error) = services::brand_icon::initialize_identity(&context.config().identifier) {
        eprintln!("{error}");
    }
    if let Err(error) = services::permissions::wait_for_previous_instance() {
        eprintln!("{error}");
        return;
    }
    let app = tauri::Builder::default()
        // Registered before anything else so a second launch hands its arguments
        // to the running app and exits here, rather than getting as far as
        // spawning a second JoyShockMapper -- two mappers fight over the same
        // controller and telemetry port, and the tray leaves the first window
        // hidden, which is exactly how a duplicate goes unnoticed.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // A person re-opening the app expects the window back; the logon
            // task firing while the app already runs must not pop one open.
            if !launched_at_autostart(argv) {
                show_main_window(app);
            }
        }))
        .plugin(tauri_plugin_process::init())
        .plugin(tauri::plugin::Builder::<tauri::Wry>::new("app-context-menu")
            // Cancel only the webview default. Rows and binding capture still receive right-clicks.
            .js_init_script("window.addEventListener('contextmenu', event => event.preventDefault(), true);")
            .build())
        .manage(AppState::default())
        .setup(|app| {
            if services::permissions::request_at_launch(app.handle(), launched_at_autostart(std::env::args())) {
                return Ok(());
            }
            let state = app.state::<AppState>().inner().clone();
            runtime::ensure_required_files(&app.handle()).map_err(std::io::Error::other)?;
            services::slots::initialize(app.handle()).map_err(std::io::Error::other)?;
            services::layer_toast::initialize(app.handle());
            telemetry::start(app.handle().clone(), state.clone());
            // Whether Studio is in front, from Windows rather than the
            // window's focus events (services/foreground.rs).
            services::foreground::start(app.handle().clone());
            if let Err(error) = services::virtual_keyboard::initialize(app.handle()) { eprintln!("Keyboard initialization failed: {error}"); }
            services::global_chords::start(app.handle().clone(), state.clone());
            // Built hidden and click-through up front: creating a WebView window
            // costs around 100ms, which is not something to spend on the first
            // touch of a pad menu. It draws nothing and receives nothing until
            // overlay_set_enabled turns the emitter on.
            if let Err(error) = services::overlay::ensure(&app.handle()) {
                eprintln!("Failed to prepare the trackpad overlay: {error}");
            }
            services::overlay::start_stacking_guard(app.handle().clone());
            services::overlay::start_config_watch(app.handle().clone());
            if let Err(error) = services::hud::ensure(&app.handle()) {
                eprintln!("Failed to prepare the calibration HUD: {error}");
            }
            // ... and put it back on if that is how it was left. Without this
            // the overlay silently defaults to off on every launch, which reads
            // as the feature having broken rather than as a setting.
            if runtime::read_runtime_mapping_state(&app.handle())
                .map(|s| s.trackpad_overlay_enabled)
                .unwrap_or(false)
            {
                if let Err(error) = services::overlay::set_enabled(&app.handle(), &state, true) {
                    eprintln!("Failed to restore the trackpad overlay: {error}");
                }
            }
            services::profile_library::start(app.handle().clone());
            // Settings ▸ Startup ▸ What loads first (console v2, D20): its
            // configuration becomes the live one before the mapper starts.
            if let Err(error) = if services::slots::enabled() {Ok(())} else {runtime::apply_startup_choice(&app.handle())} {
                eprintln!("Could not load the startup configuration: {error}");
            }
            if let Err(error) = sync_hidhide_whitelist_if_available(&app.handle()) {
                eprintln!(
                    "Failed to sync HidHide whitelist before launching JoyShockMapper: {error}"
                );
            }
            if let Err(error) = hidhide::sync_azeron_native_interfaces(&app.handle()) {
                eprintln!("Failed to hide enrolled Azeron native controllers before mapper launch: {error}");
            }
            if let Err(error) = jsm_process::launch_jsm(&app.handle(), &state) {
                eprintln!("Failed to auto-launch JoyShockMapper from Tauri: {error}");
            }
            hidhide::start_azeron_guard(app.handle().clone());

            // Closing the window (see the on_window_event handler below) hides
            // it rather than quitting -- JoyShockMapper keeps running and the
            // controller keeps working, matching Steam Input's own background
            // behavior. The tray icon is what makes that discoverable/reversible
            // instead of the app just vanishing with no way back but the taskbar.
            // It is the only icon: the mapper's own is off (services/tray_menu.rs).
            services::tray_menu::install(&app.handle())?;
            services::area_picker::prepare(&app.handle());
            // ... in the accent chosen last time (services/brand_icon.rs).
            services::brand_icon::restore(&app.handle());
            // The logon task points at the exe by path; refresh it in case the
            // install moved (the JSM Studio -> JSM Evolved rename did that).
            std::thread::spawn(services::autostart::refresh_after_launch);
            // Updates (console v2, D19): asked once as the app starts; the
            // update line, About and Startup share the answer.
            let update_app = app.handle().clone();
            std::thread::spawn(move || {
                // After the window and the mapper, not competing with them.
                std::thread::sleep(std::time::Duration::from_secs(3));
                services::brand_icon::record_window_status(&update_app);
                tauri::async_runtime::block_on(services::updates::check(&update_app));
            });

            // The window starts hidden (tauri.conf.json) so an autostart launch
            // never flashes it visible before this decides otherwise. Everything
            // that makes the controller usable (JoyShockMapper, telemetry) has
            // already started above regardless of this flag -- only the window's
            // visibility depends on it.
            // Settings ▸ Startup ▸ Start in the tray (D20): off shows the window
            // even when the logon task started the app.
            let start_in_tray = runtime::read_runtime_mapping_state(&app.handle())
                .map(|state| state.start_in_tray)
                .unwrap_or(true);
            if show_window_at_launch(std::env::args(), start_in_tray) {
                show_main_window(&app.handle());
            } else {
                hide_editor_view(app.handle());
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            services::permissions::permission_status,
            services::permissions::save_permission_preferences,
            services::permissions::set_windows_sign_in_enabled,
            services::permissions::restart_as_administrator,
            services::appearance::load_appearance_preferences,
            services::appearance::save_appearance_preference,
            commands::reset_default_settings,
            commands::launch_jsm,
            commands::get_mapper_status,
            commands::get_layer_stack,
            commands::list_steam_layouts,
            commands::read_steam_layout,
            commands::set_autoload_rule_paused,
            commands::set_calibration_hud_enabled,
            services::virtual_keyboard::keyboard_preferences,
            services::virtual_keyboard::keyboard_save_preferences,
            services::virtual_keyboard::keyboard_state,
            services::virtual_keyboard::keyboard_accessibility_active,
            services::virtual_keyboard::keyboard_set_open,
            commands::overlay_set_enabled,
            commands::ui_set_refresh_hz,
            commands::overlay_set_refresh_hz,
            commands::overlay_set_bounds,
            commands::overlay_workarea,
            commands::area_picker_open,
            commands::area_picker_state,
            commands::area_picker_next_monitor,
            commands::area_picker_close,
            commands::terminate_jsm,
            commands::minimize_temporarily,
            commands::resume_studio_navigation,
            commands::apply_profile,
            commands::get_runtime_mapping_state,
            commands::set_mapping_enabled,
            commands::set_autoload_enabled,
            commands::list_autoload_rules,
            commands::list_running_processes,
            commands::get_autoload_fallback,
            commands::set_autoload_fallback,
            commands::set_controller_nav_enabled,
            commands::set_studio_testing,
            commands::controller_feedback,
            commands::set_default_polling_ms,
            commands::set_global_timing,
            commands::set_cyborg_stick_defaults,
            commands::mouse_side_buttons,
            commands::list_global_chords,
            commands::save_global_chord,
            commands::delete_global_chord,
            commands::save_autoload_rule,
            commands::delete_autoload_rule,
            commands::app_icon,
            commands::pick_executable,
            services::app_icon::pick_config_import,
            commands::recalibrate_gyro,
            commands::get_windows_pointer_speed,
            commands::get_calibration_seconds,
            commands::set_calibration_seconds,
            commands::set_controller_preferences,
            commands::play_controller_sound,
            commands::preview_controller_tones,
            commands::sound_library_list,
            commands::sound_library_import,
            commands::sound_library_read_audio,
            commands::sound_library_save,
            commands::sound_library_rename,
            commands::sound_library_set_gain,
            commands::sound_library_delete,
            commands::library_list_profiles,
            commands::library_list_profile_meta,
            commands::library_save_profile,
            commands::library_load_profile,
            commands::get_active_profile,
            commands::activate_library_profile,
            commands::library_create_profile,
            commands::library_rename_profile,
            commands::library_delete_profile,
            commands::library_copy_active_profile,
            commands::load_calibration_preset,
            commands::read_calibration_preset,
            commands::save_calibration_preset,
            commands::run_calibration_command,
            commands::list_jsm_controllers,
            commands::reconnect_jsm_controllers,
            commands::get_backend_choice,
            commands::set_backend_choice,
            commands::get_latest_telemetry_sample,
            commands::get_hidhide_status,
            commands::set_hidhide_active,
            commands::set_hidhide_device_hidden,
            commands::sync_hidhide_whitelist,
            commands::install_bundled_hidhide,
            commands::open_hidhide_client,
            commands::open_external,
            commands::open_config_directory,
            commands::get_config_directory,
            commands::get_slots,
            commands::save_slots,
            commands::activate_slot,
            commands::slot_toast_ready,
            commands::layer_toast_ready,
            commands::get_layer_toast_settings,
            commands::save_layer_toast_settings,
            commands::assign_slot,
            commands::read_config_file,
            commands::start_input_debug_hook,
            commands::stop_input_debug_hook,
            commands::get_input_debug_hook_status,
            commands::get_ai_settings,
            commands::save_ai_settings,
            commands::generate_ai_mapping,
            services::ai::set_ai_key,
            services::ai::forget_ai_credentials,
            services::ai::test_ai_connection,
            services::ai::detect_local_ai_models,
            services::ai::chatgpt_sign_in_command,
            services::ai::chatgpt_cancel_sign_in,
            services::bases::list_builtin_bases,
            services::steam_library::list_recent_steam_games,
            services::steam_library::steam_game_art,
            services::game_artwork::load_game_artwork,
            services::game_artwork::pick_game_artwork,
            services::game_artwork::save_game_artwork,
            services::steam_library::steam_app_for_exe,
            services::steam_library::list_running_games,
            commands::get_autostart_enabled,
            commands::set_autostart_enabled,
            commands::tray_menu_place,
            commands::tray_menu_hide,
            commands::tray_show_studio,
            commands::tray_quit,
            commands::set_brand_icon,
            commands::get_update_status,
            commands::check_for_updates,
            commands::install_update,
            commands::get_startup_preferences,
            commands::set_startup_preferences,
            commands::reorder_global_chords,
            commands::list_recent_console_commands,
            commands::record_console_command,
            commands::clear_recent_console_commands,
            commands::read_gyro_tuning,
            commands::get_foreground_app,
            commands::restart_mapper,
        ])
        .on_window_event(|window, event| {
            // The tray menu dismisses as a native menu does: on losing focus.
            if window.label() == services::tray_menu::TRAY_MENU_LABEL {
                if let WindowEvent::Focused(false) = event {
                    let _ = window.hide();
                }
                return;
            }
            if window.label() == "main" {
                let state = window.state::<AppState>();
                match event {
                    WindowEvent::Focused(focused) if services::foreground::FOLLOW_WINDOW_EVENTS => {
                        state.telemetry_ui_active.store(*focused, std::sync::atomic::Ordering::Relaxed);
                        let app = window.app_handle().clone();
                        let focused = *focused;
                        std::thread::spawn(move || commands::studio_focus_changed(&app, focused));
                    }
                    WindowEvent::CloseRequested { .. } => state.telemetry_ui_active.store(
                        false, std::sync::atomic::Ordering::Relaxed),
                    _ => {}
                }
            }
            // Hide instead of destroying: JoyShockMapper and the telemetry
            // socket keep running, so the controller never stops working just
            // because the window closed. Only the tray's Quit item (or an
            // explicit app_handle.exit()) tears anything down -- see below.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if window.hide().is_ok() && window.label() == "main" {
                    hide_editor_view(window.app_handle());
                }
            }
        })
        .build(context)
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
            let state = app_handle.state::<AppState>();
            if let Err(error) = jsm_process::terminate_jsm(app_handle, state.inner()) {
                eprintln!("Failed to terminate JoyShockMapper during Tauri shutdown: {error}");
            }
            if let Err(error) = input_debug::stop() {
                eprintln!("Failed to stop input debug hook during Tauri shutdown: {error}");
            }
        }
    });
}

// Tauri's window visibility and WebView2's rendering visibility are separate.
// Put just the editor to sleep in the tray. The overlay and mapper stay live.
fn hide_editor_view(app_handle: &tauri::AppHandle) {
    if let Some(window) = app_handle.get_webview_window("main") {
        let _ = window.as_ref().hide();
    }
}

pub(crate) fn show_main_window(app_handle: &tauri::AppHandle) {
    if let Some(window) = app_handle.get_webview_window("main") {
        let _ = window.as_ref().show();
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn sync_hidhide_whitelist_if_available(app: &tauri::AppHandle) -> Result<(), String> {
    let status = hidhide::get_status(app, None)?;
    if status.supported
        && status.installed
        && !status.requires_elevation
        && !status.whitelist_synced
    {
        let _ = hidhide::sync_whitelist(app, None)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::launched_at_autostart;

    #[test]
    fn only_the_autostart_flag_suppresses_the_window() {
        let exe = "JSM Evolved.exe".to_string();
        assert!(launched_at_autostart(vec![exe.clone(), "--autostart".into()]));
        // A second launch from the shortcut must still restore the window.
        assert!(!launched_at_autostart(vec![exe.clone()]));
        assert!(!launched_at_autostart(vec![exe, "--autostarted".into()]));
    }

    #[test]
    fn start_in_tray_decides_only_the_logon_launch() {
        use super::show_window_at_launch;
        let exe = "JSM Evolved.exe".to_string();
        assert!(!show_window_at_launch(vec![exe.clone(), "--autostart".into()], true));
        assert!(show_window_at_launch(vec![exe.clone(), "--autostart".into()], false));
        assert!(show_window_at_launch(vec![exe.clone()], true));
        assert!(show_window_at_launch(vec![exe], false));
    }
}
