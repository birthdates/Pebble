use std::fs;
use std::path::PathBuf;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

use crate::db::{SshTunnelConfig, SslMode};

const APP_DATA_FILENAME: &str = "pebble_data.json";
const MAX_RECENT_CONNECTIONS: usize = 8;
const MAX_QUERY_HISTORY: usize = 100;
const DEFAULT_PAGE_SIZE: i64 = 50;
const DEFAULT_SLOW_QUERY_THRESHOLD_MS: f64 = 500.0;
const DEFAULT_ACTIVE_THEME_ID: &str = "pebble-dark";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedConnection {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub user: String,
    pub database: String,
    pub ssl_mode: SslMode,
    pub ssh_tunnel: Option<SshTunnelConfig>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentConnection {
    pub id: String,
    pub label: String,
    pub host: String,
    pub port: u16,
    pub user: String,
    pub database: String,
    pub ssl_mode: SslMode,
    pub ssh_tunnel: Option<SshTunnelConfig>,
    pub last_connected_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUiColors {
    pub bg_app: String,
    pub bg_surface: String,
    pub bg_elevated: String,
    pub border_subtle: String,
    pub accent_primary: String,
    pub accent_on_primary: String,
    pub accent_soft: String,
    pub accent_text: String,
    pub text_primary: String,
    pub text_muted: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorGridColors {
    pub bg_editor: String,
    pub bg_grid_header: String,
    pub bg_grid_row_alt: String,
    pub bg_grid_row_hover: String,
    pub text_grid_cell: String,
    pub text_null_badge: String,
    pub syntax_keyword: String,
    pub syntax_type: String,
    pub syntax_string: String,
    #[serde(default = "default_syntax_number")]
    pub syntax_number: String,
    #[serde(default = "default_syntax_function")]
    pub syntax_function: String,
    #[serde(default = "default_syntax_operator")]
    pub syntax_operator: String,
    #[serde(default = "default_syntax_comment")]
    pub syntax_comment: String,
    #[serde(default = "default_syntax_identifier")]
    pub syntax_identifier: String,
    pub status_connected: String,
    pub status_warning: String,
    pub status_error: String,
}

fn default_syntax_number() -> String {
    "#d19a66".to_string()
}

fn default_syntax_function() -> String {
    "#79c0ff".to_string()
}

fn default_syntax_operator() -> String {
    "#8f9994".to_string()
}

fn default_syntax_comment() -> String {
    "#68736d".to_string()
}

fn default_syntax_identifier() -> String {
    "#e6ebe8".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomTheme {
    pub id: String,
    pub name: String,
    pub mode: String,
    pub app_ui: AppUiColors,
    pub editor_grid: EditorGridColors,
}

fn default_active_theme_id() -> String {
    DEFAULT_ACTIVE_THEME_ID.to_string()
}

fn default_auto_row_spacing() -> bool {
    true
}

fn default_editor_font_size() -> u32 {
    13
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    #[serde(default = "default_active_theme_id")]
    pub active_theme_id: String,
    pub default_page_size: i64,
    pub slow_query_threshold_ms: f64,
    #[serde(default = "default_auto_row_spacing")]
    pub auto_row_spacing: bool,
    #[serde(default = "default_editor_font_size")]
    pub editor_font_size: u32,
    #[serde(default)]
    pub sidebar_width: Option<u32>,
    #[serde(default)]
    pub editor_height: Option<u32>,
    #[serde(default)]
    pub column_widths: std::collections::HashMap<String, u32>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            active_theme_id: DEFAULT_ACTIVE_THEME_ID.to_string(),
            default_page_size: DEFAULT_PAGE_SIZE,
            slow_query_threshold_ms: DEFAULT_SLOW_QUERY_THRESHOLD_MS,
            auto_row_spacing: true,
            editor_font_size: 13,
            sidebar_width: None,
            editor_height: None,
            column_widths: std::collections::HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryHistoryEntry {
    pub id: String,
    pub sql: String,
    pub connection_label: String,
    pub row_count: usize,
    pub affected_rows: Option<u64>,
    pub byte_size: usize,
    pub execution_time_ms: f64,
    pub status: String,
    pub error_message: Option<String>,
    pub executed_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryHistoryInput {
    pub sql: String,
    pub connection_label: String,
    pub row_count: usize,
    pub affected_rows: Option<u64>,
    pub byte_size: usize,
    pub execution_time_ms: f64,
    pub status: String,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppData {
    #[serde(default)]
    pub saved_connections: Vec<SavedConnection>,
    #[serde(default)]
    pub recent_connections: Vec<RecentConnection>,
    #[serde(default)]
    pub custom_themes: Vec<CustomTheme>,
    #[serde(default)]
    pub query_history: Vec<QueryHistoryEntry>,
    #[serde(default)]
    pub settings: AppSettings,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveConnectionInput {
    pub id: Option<String>,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub user: String,
    pub database: String,
    pub ssl_mode: SslMode,
    pub ssh_tunnel: Option<SshTunnelConfig>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentConnectionInput {
    pub host: String,
    pub port: u16,
    pub user: String,
    pub database: String,
    pub ssl_mode: SslMode,
    pub ssh_tunnel: Option<SshTunnelConfig>,
}

fn app_data_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data directory: {e}"))?;
    Ok(dir.join(APP_DATA_FILENAME))
}

fn read_app_data_from_disk(app: &AppHandle) -> Result<AppData, String> {
    let path = app_data_file_path(app)?;
    if !path.exists() {
        return Ok(AppData::default());
    }
    let raw =
        fs::read_to_string(&path).map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
    if raw.trim().is_empty() {
        return Ok(AppData::default());
    }
    serde_json::from_str(&raw).map_err(|e| format!("Failed to parse {}: {e}", path.display()))
}

fn write_app_data_to_disk(app: &AppHandle, data: &AppData) -> Result<(), String> {
    let path = app_data_file_path(app)?;
    let serialized = serde_json::to_string_pretty(data)
        .map_err(|e| format!("Failed to serialize app data: {e}"))?;
    fs::write(&path, serialized).map_err(|e| format!("Failed to write {}: {e}", path.display()))
}

#[tauri::command]
pub fn load_app_data(app: AppHandle) -> Result<AppData, String> {
    read_app_data_from_disk(&app)
}

#[tauri::command]
pub fn save_connection(app: AppHandle, connection: SaveConnectionInput) -> Result<AppData, String> {
    let mut data = read_app_data_from_disk(&app)?;
    let now = Utc::now().to_rfc3339();
    let trimmed_name = connection.name.trim();
    let display_name = if trimmed_name.is_empty() {
        format!(
            "{}:{}/{}",
            connection.host, connection.port, connection.database
        )
    } else {
        trimmed_name.to_string()
    };

    if let Some(existing_id) = connection.id
        && let Some(item) = data
            .saved_connections
            .iter_mut()
            .find(|c| c.id == existing_id)
    {
        item.name = display_name;
        item.host = connection.host;
        item.port = connection.port;
        item.user = connection.user;
        item.database = connection.database;
        item.ssl_mode = connection.ssl_mode;
        item.ssh_tunnel = connection.ssh_tunnel;
        write_app_data_to_disk(&app, &data)?;
        return Ok(data);
    }

    data.saved_connections.push(SavedConnection {
        id: Uuid::new_v4().to_string(),
        name: display_name,
        host: connection.host,
        port: connection.port,
        user: connection.user,
        database: connection.database,
        ssl_mode: connection.ssl_mode,
        ssh_tunnel: connection.ssh_tunnel,
        created_at: now,
    });

    write_app_data_to_disk(&app, &data)?;
    Ok(data)
}

#[tauri::command]
pub fn delete_saved_connection(app: AppHandle, id: String) -> Result<AppData, String> {
    let mut data = read_app_data_from_disk(&app)?;
    data.saved_connections.retain(|c| c.id != id);
    write_app_data_to_disk(&app, &data)?;
    Ok(data)
}

#[tauri::command]
pub fn record_recent_connection(
    app: AppHandle,
    connection: RecentConnectionInput,
) -> Result<AppData, String> {
    let mut data = read_app_data_from_disk(&app)?;
    let now = Utc::now().to_rfc3339();
    let label = format!(
        "{}:{}/{}",
        connection.host, connection.port, connection.database
    );

    data.recent_connections.retain(|c| {
        !(c.host == connection.host
            && c.port == connection.port
            && c.user == connection.user
            && c.database == connection.database)
    });

    data.recent_connections.insert(
        0,
        RecentConnection {
            id: Uuid::new_v4().to_string(),
            label,
            host: connection.host,
            port: connection.port,
            user: connection.user,
            database: connection.database,
            ssl_mode: connection.ssl_mode,
            ssh_tunnel: connection.ssh_tunnel,
            last_connected_at: now,
        },
    );

    if data.recent_connections.len() > MAX_RECENT_CONNECTIONS {
        data.recent_connections.truncate(MAX_RECENT_CONNECTIONS);
    }

    write_app_data_to_disk(&app, &data)?;
    Ok(data)
}

#[tauri::command]
pub fn update_settings(app: AppHandle, settings: AppSettings) -> Result<AppData, String> {
    let mut data = read_app_data_from_disk(&app)?;
    data.settings = settings;
    write_app_data_to_disk(&app, &data)?;
    Ok(data)
}

#[tauri::command]
pub fn save_custom_theme(app: AppHandle, theme: CustomTheme) -> Result<AppData, String> {
    let mut data = read_app_data_from_disk(&app)?;
    if let Some(existing) = data.custom_themes.iter_mut().find(|t| t.id == theme.id) {
        *existing = theme;
    } else {
        data.custom_themes.push(theme);
    }
    write_app_data_to_disk(&app, &data)?;
    Ok(data)
}

#[tauri::command]
pub fn delete_custom_theme(app: AppHandle, id: String) -> Result<AppData, String> {
    let mut data = read_app_data_from_disk(&app)?;
    data.custom_themes.retain(|t| t.id != id);
    if data.settings.active_theme_id == id {
        data.settings.active_theme_id = DEFAULT_ACTIVE_THEME_ID.to_string();
        data.settings.theme = "dark".to_string();
    }
    write_app_data_to_disk(&app, &data)?;
    Ok(data)
}

#[tauri::command]
pub fn record_query_history(app: AppHandle, entry: QueryHistoryInput) -> Result<AppData, String> {
    let mut data = read_app_data_from_disk(&app)?;
    let now = Utc::now().to_rfc3339();

    data.query_history.insert(
        0,
        QueryHistoryEntry {
            id: Uuid::new_v4().to_string(),
            sql: entry.sql,
            connection_label: entry.connection_label,
            row_count: entry.row_count,
            affected_rows: entry.affected_rows,
            byte_size: entry.byte_size,
            execution_time_ms: entry.execution_time_ms,
            status: entry.status,
            error_message: entry.error_message,
            executed_at: now,
        },
    );

    if data.query_history.len() > MAX_QUERY_HISTORY {
        data.query_history.truncate(MAX_QUERY_HISTORY);
    }

    write_app_data_to_disk(&app, &data)?;
    Ok(data)
}

#[tauri::command]
pub fn clear_query_history(app: AppHandle) -> Result<AppData, String> {
    let mut data = read_app_data_from_disk(&app)?;
    data.query_history.clear();
    write_app_data_to_disk(&app, &data)?;
    Ok(data)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SqlFilePayload {
    pub path: String,
    pub name: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedSqlFile {
    pub path: String,
    pub name: String,
}

#[tauri::command]
pub async fn open_sql_file() -> Result<Option<SqlFilePayload>, String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("SQL Scripts", &["sql", "txt"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };

    let path = file.path().to_path_buf();
    let bytes = fs::read(&path).map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
    let content = String::from_utf8(bytes)
        .map_err(|e| format!("File {} is not valid UTF-8: {e}", path.display()))?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("query.sql")
        .to_string();

    Ok(Some(SqlFilePayload {
        path: path.to_string_lossy().to_string(),
        name,
        content,
    }))
}

#[tauri::command]
pub async fn save_sql_file(
    path: Option<String>,
    content: String,
) -> Result<Option<SavedSqlFile>, String> {
    let target_path = match path.filter(|p| !p.trim().is_empty()) {
        Some(existing) => PathBuf::from(existing),
        None => {
            let Some(file) = rfd::AsyncFileDialog::new()
                .add_filter("SQL Scripts", &["sql", "txt"])
                .set_file_name("query_1.sql")
                .save_file()
                .await
            else {
                return Ok(None);
            };
            file.path().to_path_buf()
        }
    };

    fs::write(&target_path, content.as_bytes())
        .map_err(|e| format!("Failed to save {}: {e}", target_path.display()))?;

    let name = target_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("query.sql")
        .to_string();

    Ok(Some(SavedSqlFile {
        path: target_path.to_string_lossy().to_string(),
        name,
    }))
}
