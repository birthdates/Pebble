mod db;
mod storage;

use db::{
    connect_postgres, disconnect_postgres, execute_query, list_tables, query_table_page, PgState,
};
use storage::{
    delete_saved_connection, load_app_data, record_recent_connection, save_connection,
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
            query_table_page,
            execute_query,
            load_app_data,
            save_connection,
            delete_saved_connection,
            record_recent_connection,
            update_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
