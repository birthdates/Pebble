mod db;
mod storage;

use db::{
    PgState, cancel_backend_query, commit_table_edits, connect_postgres, disconnect_postgres,
    execute_query, explain_query, list_server_activity, list_ssh_keys, list_tables,
    query_table_page,
};
use storage::{
    clear_query_history, delete_custom_theme, delete_saved_connection, load_app_data,
    open_sql_file, record_query_history, record_recent_connection, save_connection,
    save_custom_theme, save_sql_file, update_settings,
};
#[cfg(target_os = "macos")]
use tauri::Emitter;
#[cfg(target_os = "windows")]
use tauri::Manager;
#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(PgState::default())
        .setup(|app| {
            #[cfg(target_os = "windows")]
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_decorations(false);
            }

            #[cfg(target_os = "macos")]
            {
                let app_menu = Submenu::with_items(
                    app,
                    "Pebble",
                    true,
                    &[
                        &PredefinedMenuItem::about(app, Some("About Pebble"), None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::services(app, None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::hide(app, Some("Hide Pebble"))?,
                        &PredefinedMenuItem::hide_others(app, None)?,
                        &PredefinedMenuItem::show_all(app, None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::quit(app, Some("Quit Pebble"))?,
                    ],
                )?;

                let new_script_item = MenuItem::with_id(
                    app,
                    "new-script-file",
                    "New Script",
                    true,
                    Some("CmdOrCtrl+N"),
                )?;
                let open_script_item = MenuItem::with_id(
                    app,
                    "open-script-file",
                    "Open Script File...",
                    true,
                    Some("CmdOrCtrl+O"),
                )?;
                let save_script_item = MenuItem::with_id(
                    app,
                    "save-script-file",
                    "Save Script File",
                    true,
                    Some("CmdOrCtrl+S"),
                )?;
                let file_menu = Submenu::with_items(
                    app,
                    "File",
                    true,
                    &[
                        &new_script_item,
                        &open_script_item,
                        &save_script_item,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::close_window(app, None)?,
                    ],
                )?;

                let edit_menu = Submenu::with_items(
                    app,
                    "Edit",
                    true,
                    &[
                        &PredefinedMenuItem::undo(app, None)?,
                        &PredefinedMenuItem::redo(app, None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::cut(app, None)?,
                        &PredefinedMenuItem::copy(app, None)?,
                        &PredefinedMenuItem::paste(app, None)?,
                        &PredefinedMenuItem::select_all(app, None)?,
                    ],
                )?;

                let window_menu = Submenu::with_items(
                    app,
                    "Window",
                    true,
                    &[
                        &PredefinedMenuItem::minimize(app, None)?,
                        &PredefinedMenuItem::maximize(app, None)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::close_window(app, None)?,
                    ],
                )?;

                let menu =
                    Menu::with_items(app, &[&app_menu, &file_menu, &edit_menu, &window_menu])?;
                app.set_menu(menu)?;

                app.on_menu_event(|app_handle, event| {
                    if event.id() == "new-script-file" {
                        let _ = app_handle.emit("menu-new-script", ());
                    } else if event.id() == "open-script-file" {
                        let _ = app_handle.emit("menu-open-script", ());
                    } else if event.id() == "save-script-file" {
                        let _ = app_handle.emit("menu-save-script", ());
                    }
                });
            }

            #[cfg(not(target_os = "macos"))]
            let _ = app;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            connect_postgres,
            disconnect_postgres,
            list_tables,
            list_ssh_keys,
            query_table_page,
            commit_table_edits,
            execute_query,
            explain_query,
            list_server_activity,
            cancel_backend_query,
            load_app_data,
            save_connection,
            delete_saved_connection,
            record_recent_connection,
            update_settings,
            save_custom_theme,
            delete_custom_theme,
            record_query_history,
            clear_query_history,
            open_sql_file,
            save_sql_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
