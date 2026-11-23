mod db;
mod storage;

use db::{
    cancel_backend_query, commit_table_edits, connect_postgres, disconnect_postgres, execute_query,
    explain_query, list_server_activity, list_ssh_keys, list_tables, query_table_page, PgState,
};
use storage::{
    clear_query_history, delete_custom_theme, delete_saved_connection, load_app_data,
    record_query_history, record_recent_connection, save_connection, save_custom_theme,
    update_settings,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(PgState::default())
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
