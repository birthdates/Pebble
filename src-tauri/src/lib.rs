mod db;

use db::{
    connect_postgres, disconnect_postgres, execute_query, list_tables, query_table_page, PgState,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
