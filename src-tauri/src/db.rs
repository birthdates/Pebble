use std::net::TcpListener;
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, Utc};
use native_tls::TlsConnector;
use postgres_native_tls::MakeTlsConnector;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;
use tokio::net::TcpStream;
use tokio::process::{Child, Command};
use tokio::sync::Mutex;
use tokio::time::sleep;
use tokio_postgres::types::Type;
use tokio_postgres::{Client, Config, NoTls, Row, SimpleQueryMessage};
use uuid::Uuid;

const DEFAULT_HOST: &str = "localhost";
const DEFAULT_PORT: u16 = 5432;
const DEFAULT_SSH_PORT: u16 = 22;
const DEFAULT_USER: &str = "postgres";
const DEFAULT_DATABASE: &str = "postgres";
const MAX_PAGE_SIZE: i64 = 500;
const SSH_TUNNEL_TIMEOUT: Duration = Duration::from_secs(10);
const SSH_POLL_INTERVAL: Duration = Duration::from_millis(100);

pub struct PgState {
    pub client: Mutex<Option<Arc<Client>>>,
    pub connection_label: Mutex<Option<String>>,
    pub ssh_process: Mutex<Option<Child>>,
}

impl Default for PgState {
    fn default() -> Self {
        Self {
            client: Mutex::new(None),
            connection_label: Mutex::new(None),
            ssh_process: Mutex::new(None),
        }
    }
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SslMode {
    Disable,
    #[default]
    Prefer,
    Require,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SshTunnelConfig {
    pub enabled: bool,
    pub host: Option<String>,
    pub port: Option<u16>,
    pub user: Option<String>,
    pub private_key_path: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectConfig {
    pub host: Option<String>,
    pub port: Option<u16>,
    pub user: Option<String>,
    pub password: Option<String>,
    pub database: Option<String>,
    pub ssl_mode: Option<SslMode>,
    pub ssh_tunnel: Option<SshTunnelConfig>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionStatus {
    pub connected: bool,
    pub label: String,
    pub server_version: Option<String>,
    pub ssl_active: bool,
    pub ssh_active: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableInfo {
    pub schema: String,
    pub name: String,
    pub estimated_rows: i64,
    pub columns: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColumnMeta {
    pub name: String,
    pub data_type: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryStats {
    pub row_count: usize,
    pub affected_rows: Option<u64>,
    pub byte_size: usize,
    pub execution_time_ms: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatementResult {
    pub statement_index: usize,
    pub columns: Vec<ColumnMeta>,
    pub rows: Vec<Vec<Value>>,
    pub stats: QueryStats,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptExecutionResult {
    pub results: Vec<StatementResult>,
    pub stats: QueryStats,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExplainResult {
    pub plan_json: Value,
    pub execution_time_ms: f64,
    pub planning_time_ms: Option<f64>,
    pub actual_execution_time_ms: Option<f64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaginatedTableResult {
    pub schema: String,
    pub table: String,
    pub page: i64,
    pub page_size: i64,
    pub estimated_total_rows: i64,
    pub primary_key_columns: Vec<String>,
    pub columns: Vec<ColumnMeta>,
    pub rows: Vec<Vec<Value>>,
    pub stats: QueryStats,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyValueInput {
    pub column: String,
    pub value: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CellEditInput {
    pub keys: Vec<KeyValueInput>,
    pub column_name: String,
    pub new_value: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitEditsResult {
    pub updated_rows: u64,
    pub execution_time_ms: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivitySession {
    pub pid: i32,
    pub usename: String,
    pub datname: String,
    pub application_name: String,
    pub state: String,
    pub wait_event: Option<String>,
    pub duration_ms: f64,
    pub query: String,
}

fn format_pg_error(prefix: &str, err: &tokio_postgres::Error) -> String {
    if let Some(db_err) = err.as_db_error() {
        let mut msg = format!(
            "{prefix}: {} ({}): {}",
            db_err.severity(),
            db_err.code().code(),
            db_err.message()
        );
        if let Some(detail) = db_err.detail() {
            msg.push_str(&format!(" — {detail}"));
        }
        if let Some(hint) = db_err.hint() {
            msg.push_str(&format!(" (Hint: {hint})"));
        }
        if let Some(pos) = db_err.position() {
            match pos {
                tokio_postgres::error::ErrorPosition::Original(offset) => {
                    msg.push_str(&format!(" [at char {offset}]"));
                }
                tokio_postgres::error::ErrorPosition::Internal { position, .. } => {
                    msg.push_str(&format!(" [internal char {position}]"));
                }
            }
        }
        msg
    } else if let Some(source) = std::error::Error::source(err) {
        format!("{prefix}: {err} ({source})")
    } else {
        format!("{prefix}: {err}")
    }
}

fn quote_ident(ident: &str) -> String {
    format!("\"{}\"", ident.replace('"', "\"\""))
}

fn format_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(2 + bytes.len() * 2);
    out.push_str("\\x");
    for byte in bytes {
        use std::fmt::Write;
        let _ = write!(out, "{byte:02x}");
    }
    out
}

fn row_value_to_json(row: &Row, idx: usize) -> Value {
    let pg_type = row.columns()[idx].type_();

    match *pg_type {
        Type::BOOL => row
            .try_get::<_, Option<bool>>(idx)
            .ok()
            .flatten()
            .map(Value::Bool)
            .unwrap_or(Value::Null),
        Type::INT2 => row
            .try_get::<_, Option<i16>>(idx)
            .ok()
            .flatten()
            .map(|v| Value::Number(v.into()))
            .unwrap_or(Value::Null),
        Type::INT4 => row
            .try_get::<_, Option<i32>>(idx)
            .ok()
            .flatten()
            .map(|v| Value::Number(v.into()))
            .unwrap_or(Value::Null),
        Type::INT8 => row
            .try_get::<_, Option<i64>>(idx)
            .ok()
            .flatten()
            .map(|v| Value::Number(v.into()))
            .unwrap_or(Value::Null),
        Type::FLOAT4 => row
            .try_get::<_, Option<f32>>(idx)
            .ok()
            .flatten()
            .and_then(|v| serde_json::Number::from_f64(f64::from(v)))
            .map(Value::Number)
            .unwrap_or(Value::Null),
        Type::FLOAT8 => row
            .try_get::<_, Option<f64>>(idx)
            .ok()
            .flatten()
            .and_then(serde_json::Number::from_f64)
            .map(Value::Number)
            .unwrap_or(Value::Null),
        Type::JSON | Type::JSONB => row
            .try_get::<_, Option<Value>>(idx)
            .ok()
            .flatten()
            .unwrap_or(Value::Null),
        Type::UUID => row
            .try_get::<_, Option<Uuid>>(idx)
            .ok()
            .flatten()
            .map(|v| Value::String(v.to_string()))
            .unwrap_or(Value::Null),
        Type::TIMESTAMPTZ => row
            .try_get::<_, Option<DateTime<Utc>>>(idx)
            .ok()
            .flatten()
            .map(|v| Value::String(v.to_rfc3339()))
            .unwrap_or(Value::Null),
        Type::TIMESTAMP => row
            .try_get::<_, Option<NaiveDateTime>>(idx)
            .ok()
            .flatten()
            .map(|v| Value::String(v.to_string()))
            .unwrap_or(Value::Null),
        Type::DATE => row
            .try_get::<_, Option<NaiveDate>>(idx)
            .ok()
            .flatten()
            .map(|v| Value::String(v.to_string()))
            .unwrap_or(Value::Null),
        Type::TIME => row
            .try_get::<_, Option<NaiveTime>>(idx)
            .ok()
            .flatten()
            .map(|v| Value::String(v.to_string()))
            .unwrap_or(Value::Null),
        Type::BYTEA => row
            .try_get::<_, Option<Vec<u8>>>(idx)
            .ok()
            .flatten()
            .map(|v| Value::String(format_hex(&v)))
            .unwrap_or(Value::Null),
        _ => row
            .try_get::<_, Option<String>>(idx)
            .ok()
            .flatten()
            .map(Value::String)
            .unwrap_or(Value::Null),
    }
}

fn allocate_local_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Failed to allocate local tunnel port: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Failed to read local tunnel port: {e}"))?
        .port();
    drop(listener);
    Ok(port)
}

async fn stop_ssh_tunnel(state: &State<'_, PgState>) {
    let mut guard = state.ssh_process.lock().await;
    if let Some(mut child) = guard.take() {
        let _ = child.kill().await;
        let _ = child.wait().await;
    }
}

fn expand_tilde(raw_path: &str) -> String {
    if let Some(stripped) = raw_path.strip_prefix("~/")
        && let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE"))
    {
        return format!("{home}/{stripped}");
    }
    raw_path.to_string()
}

#[tauri::command]
pub fn list_ssh_keys() -> Vec<String> {
    let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) else {
        return Vec::new();
    };
    let ssh_dir = std::path::PathBuf::from(home).join(".ssh");
    let Ok(entries) = std::fs::read_dir(ssh_dir) else {
        return Vec::new();
    };

    let ignored = [
        "known_hosts",
        "known_hosts.old",
        "config",
        "authorized_keys",
    ];
    let mut keys: Vec<String> = entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if !path.is_file() {
                return None;
            }
            let name = path.file_name()?.to_str()?;
            if name.starts_with('.') || name.ends_with(".pub") || ignored.contains(&name) {
                return None;
            }
            Some(format!("~/.ssh/{name}"))
        })
        .collect();
    keys.sort();
    keys
}

async fn start_ssh_tunnel(
    ssh: &SshTunnelConfig,
    remote_pg_host: &str,
    remote_pg_port: u16,
) -> Result<(u16, Child), String> {
    let ssh_host = ssh
        .host
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "SSH host is required when SSH tunneling is enabled.".to_string())?;

    let ssh_port = ssh.port.unwrap_or(DEFAULT_SSH_PORT);
    let local_port = allocate_local_port()?;

    let mut cmd = Command::new("ssh");
    cmd.arg("-N")
        .arg("-L")
        .arg(format!(
            "127.0.0.1:{local_port}:{remote_pg_host}:{remote_pg_port}"
        ))
        .arg("-p")
        .arg(ssh_port.to_string())
        .arg("-o")
        .arg("ExitOnForwardFailure=yes")
        .arg("-o")
        .arg("BatchMode=yes")
        .arg("-o")
        .arg("ConnectTimeout=10")
        .arg("-o")
        .arg("StrictHostKeyChecking=accept-new");

    if let Some(key_path) = ssh
        .private_key_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        cmd.arg("-i").arg(expand_tilde(key_path));
    }

    let destination = match ssh.user.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(ssh_user) => format!("{ssh_user}@{ssh_host}"),
        None => ssh_host.to_string(),
    };
    cmd.arg("--")
        .arg(destination)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to launch ssh binary: {e}"))?;

    let deadline = Instant::now() + SSH_TUNNEL_TIMEOUT;
    loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|e| format!("Failed to check SSH tunnel status: {e}"))?
        {
            return Err(format!(
                "SSH tunnel exited early with status {status}. Check your SSH host, key, or ssh-agent."
            ));
        }

        if TcpStream::connect(("127.0.0.1", local_port)).await.is_ok() {
            return Ok((local_port, child));
        }

        if Instant::now() >= deadline {
            let _ = child.kill().await;
            return Err("Timed out waiting for SSH tunnel to open.".to_string());
        }

        sleep(SSH_POLL_INTERVAL).await;
    }
}

fn build_tls_connector() -> Result<MakeTlsConnector, String> {
    let connector = TlsConnector::builder()
        .danger_accept_invalid_certs(true)
        .build()
        .map_err(|e| format!("Failed to initialize TLS connector: {e}"))?;
    Ok(MakeTlsConnector::new(connector))
}

async fn connect_pg_with_ssl(
    pg_config: &Config,
    ssl_mode: SslMode,
) -> Result<(Client, bool), String> {
    match ssl_mode {
        SslMode::Disable => {
            let (client, connection) = pg_config
                .connect(NoTls)
                .await
                .map_err(|e| format_pg_error("PostgreSQL connection failed", &e))?;
            tokio::spawn(async move {
                if let Err(err) = connection.await {
                    eprintln!("PostgreSQL connection error: {err}");
                }
            });
            Ok((client, false))
        }
        SslMode::Require => {
            let tls = build_tls_connector()?;
            let (client, connection) = pg_config
                .connect(tls)
                .await
                .map_err(|e| format_pg_error("PostgreSQL SSL connection failed", &e))?;
            tokio::spawn(async move {
                if let Err(err) = connection.await {
                    eprintln!("PostgreSQL SSL connection error: {err}");
                }
            });
            Ok((client, true))
        }
        SslMode::Prefer => {
            let tls = build_tls_connector()?;
            match pg_config.connect(tls).await {
                Ok((client, connection)) => {
                    tokio::spawn(async move {
                        if let Err(err) = connection.await {
                            eprintln!("PostgreSQL SSL connection error: {err}");
                        }
                    });
                    Ok((client, true))
                }
                Err(_) => {
                    let (client, connection) = pg_config
                        .connect(NoTls)
                        .await
                        .map_err(|e| format_pg_error("PostgreSQL connection failed", &e))?;
                    tokio::spawn(async move {
                        if let Err(err) = connection.await {
                            eprintln!("PostgreSQL connection error: {err}");
                        }
                    });
                    Ok((client, false))
                }
            }
        }
    }
}

async fn get_active_client(state: &State<'_, PgState>) -> Result<Arc<Client>, String> {
    let guard = state.client.lock().await;
    guard
        .as_ref()
        .cloned()
        .ok_or_else(|| "Not connected to a PostgreSQL server.".to_string())
}

#[tauri::command]
pub async fn connect_postgres(
    config: ConnectConfig,
    state: State<'_, PgState>,
) -> Result<ConnectionStatus, String> {
    *state.client.lock().await = None;
    *state.connection_label.lock().await = None;
    stop_ssh_tunnel(&state).await;

    let remote_host = config
        .host
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_HOST.to_string());
    let remote_port = config.port.unwrap_or(DEFAULT_PORT);
    let user = config
        .user
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_USER.to_string());
    let database = config
        .database
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_DATABASE.to_string());
    let ssl_mode = config.ssl_mode.unwrap_or_default();

    let (target_host, target_port, ssh_child, ssh_active) = match config.ssh_tunnel {
        Some(ref ssh) if ssh.enabled => {
            let (local_port, child) = start_ssh_tunnel(ssh, &remote_host, remote_port).await?;
            ("127.0.0.1".to_string(), local_port, Some(child), true)
        }
        _ => (remote_host.clone(), remote_port, None, false),
    };

    let mut pg_config = Config::new();
    pg_config.host(&target_host);
    pg_config.port(target_port);
    pg_config.user(&user);
    pg_config.dbname(&database);
    if let Some(password) = config.password.filter(|s| !s.is_empty()) {
        pg_config.password(&password);
    }

    let (client, ssl_active) = match connect_pg_with_ssl(&pg_config, ssl_mode).await {
        Ok(res) => res,
        Err(err) => {
            if let Some(mut child) = ssh_child {
                let _ = child.kill().await;
                let _ = child.wait().await;
            }
            return Err(err);
        }
    };

    let _ = client.batch_execute("SET client_encoding TO 'UTF8';").await;

    let server_version = client
        .query_one("SHOW server_version", &[])
        .await
        .ok()
        .and_then(|row| row.try_get::<_, String>(0).ok());

    let label = format!("{remote_host}:{remote_port}/{database}");

    *state.client.lock().await = Some(Arc::new(client));
    *state.connection_label.lock().await = Some(label.clone());
    *state.ssh_process.lock().await = ssh_child;

    Ok(ConnectionStatus {
        connected: true,
        label,
        server_version,
        ssl_active,
        ssh_active,
    })
}

#[tauri::command]
pub async fn disconnect_postgres(state: State<'_, PgState>) -> Result<(), String> {
    *state.client.lock().await = None;
    *state.connection_label.lock().await = None;
    stop_ssh_tunnel(&state).await;
    Ok(())
}

#[tauri::command]
pub async fn list_tables(state: State<'_, PgState>) -> Result<Vec<TableInfo>, String> {
    let client = get_active_client(&state).await?;

    let table_rows = client
        .query(
            "SELECT
                n.nspname AS schema_name,
                c.relname AS table_name,
                GREATEST(c.reltuples, 0)::bigint AS estimated_rows
             FROM pg_catalog.pg_class c
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             WHERE c.relkind IN ('r', 'p', 'v', 'm')
               AND n.nspname NOT IN ('pg_catalog', 'information_schema')
             ORDER BY n.nspname, c.relname",
            &[],
        )
        .await
        .map_err(|e| format_pg_error("Failed to list tables", &e))?;

    let col_rows = client
        .query(
            "SELECT
                n.nspname AS schema_name,
                c.relname AS table_name,
                a.attname AS column_name
             FROM pg_catalog.pg_attribute a
             JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             WHERE a.attnum > 0
               AND NOT a.attisdropped
               AND c.relkind IN ('r', 'p', 'v', 'm')
               AND n.nspname NOT IN ('pg_catalog', 'information_schema')
             ORDER BY n.nspname, c.relname, a.attnum",
            &[],
        )
        .await
        .map_err(|e| format_pg_error("Failed to list table columns", &e))?;

    let mut columns_by_table: std::collections::HashMap<(String, String), Vec<String>> =
        std::collections::HashMap::new();
    for row in col_rows {
        let schema: String = row.get(0);
        let table: String = row.get(1);
        let column: String = row.get(2);
        columns_by_table
            .entry((schema, table))
            .or_default()
            .push(column);
    }

    let tables = table_rows
        .into_iter()
        .map(|row| {
            let schema: String = row.get(0);
            let name: String = row.get(1);
            let estimated_rows: i64 = row.get(2);
            let columns = columns_by_table
                .remove(&(schema.clone(), name.clone()))
                .unwrap_or_default();
            TableInfo {
                schema,
                name,
                estimated_rows,
                columns,
            }
        })
        .collect();

    Ok(tables)
}

#[tauri::command]
pub async fn query_table_page(
    schema: String,
    table: String,
    page: i64,
    page_size: i64,
    state: State<'_, PgState>,
) -> Result<PaginatedTableResult, String> {
    let client = get_active_client(&state).await?;
    let safe_page = page.max(1);
    let safe_page_size = page_size.clamp(1, MAX_PAGE_SIZE);
    let offset = (safe_page - 1) * safe_page_size;

    let started = Instant::now();

    let est_row = client
        .query_opt(
            "SELECT GREATEST(c.reltuples, 0)::bigint
             FROM pg_catalog.pg_class c
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = $1 AND c.relname = $2",
            &[&schema, &table],
        )
        .await
        .map_err(|e| format_pg_error("Failed to fetch table metadata", &e))?;

    let estimated_total_rows = est_row.map(|r| r.get::<_, i64>(0)).unwrap_or(0);

    let pk_rows = client
        .query(
            "SELECT a.attname
             FROM pg_catalog.pg_index i
             JOIN pg_catalog.pg_class c ON c.oid = i.indrelid
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey)
             WHERE i.indisprimary
               AND n.nspname = $1
               AND c.relname = $2
             ORDER BY array_position(i.indkey, a.attnum)",
            &[&schema, &table],
        )
        .await
        .map_err(|e| format_pg_error("Failed to fetch primary keys", &e))?;

    let primary_key_columns: Vec<String> = pk_rows.into_iter().map(|r| r.get(0)).collect();

    let sql = format!(
        "SELECT * FROM {}.{} LIMIT $1 OFFSET $2",
        quote_ident(&schema),
        quote_ident(&table)
    );

    let pg_rows = client
        .query(&sql, &[&safe_page_size, &offset])
        .await
        .map_err(|e| format_pg_error("Failed to query table", &e))?;

    let execution_time_ms = started.elapsed().as_secs_f64() * 1000.0;

    let columns: Vec<ColumnMeta> = pg_rows
        .first()
        .map(|first| {
            first
                .columns()
                .iter()
                .map(|c| ColumnMeta {
                    name: c.name().to_string(),
                    data_type: c.type_().name().to_string(),
                })
                .collect()
        })
        .unwrap_or_default();

    let rows: Vec<Vec<Value>> = pg_rows
        .iter()
        .map(|row| {
            (0..row.len())
                .map(|idx| row_value_to_json(row, idx))
                .collect()
        })
        .collect();

    let byte_size = serde_json::to_vec(&rows).map(|b| b.len()).unwrap_or(0);
    let row_count = rows.len();

    Ok(PaginatedTableResult {
        schema,
        table,
        page: safe_page,
        page_size: safe_page_size,
        estimated_total_rows,
        primary_key_columns,
        columns,
        rows,
        stats: QueryStats {
            row_count,
            affected_rows: None,
            byte_size,
            execution_time_ms,
        },
    })
}

#[tauri::command]
pub async fn commit_table_edits(
    schema: String,
    table: String,
    edits: Vec<CellEditInput>,
    state: State<'_, PgState>,
) -> Result<CommitEditsResult, String> {
    if edits.is_empty() {
        return Err("No staged edits to commit.".to_string());
    }

    let client = get_active_client(&state).await?;
    let started = Instant::now();

    let type_rows = client
        .query(
            "SELECT a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod)
             FROM pg_catalog.pg_attribute a
             JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
             JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
             WHERE a.attnum > 0
               AND NOT a.attisdropped
               AND n.nspname = $1
               AND c.relname = $2",
            &[&schema, &table],
        )
        .await
        .map_err(|e| format_pg_error("Failed to resolve column types", &e))?;

    let mut col_types: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    for row in type_rows {
        col_types.insert(row.get(0), row.get(1));
    }

    client
        .batch_execute("BEGIN")
        .await
        .map_err(|e| format_pg_error("Failed to begin transaction", &e))?;

    let mut updated_rows: u64 = 0;
    let qualified_table = format!("{}.{}", quote_ident(&schema), quote_ident(&table));

    for edit in edits {
        if edit.keys.is_empty() {
            let _ = client.batch_execute("ROLLBACK").await;
            return Err("Cannot update row without primary key values.".to_string());
        }

        let target_type = match col_types.get(&edit.column_name) {
            Some(t) => t.clone(),
            None => {
                let _ = client.batch_execute("ROLLBACK").await;
                return Err(format!("Unknown column: {}", edit.column_name));
            }
        };

        let mut params: Vec<String> = Vec::new();
        let set_clause = match edit.new_value {
            Some(val) => {
                params.push(val);
                format!(
                    "{} = CAST($1 AS {target_type})",
                    quote_ident(&edit.column_name)
                )
            }
            None => format!("{} = NULL", quote_ident(&edit.column_name)),
        };

        let mut where_parts: Vec<String> = Vec::with_capacity(edit.keys.len());
        for key in edit.keys {
            let pk_type = match col_types.get(&key.column) {
                Some(t) => t.clone(),
                None => {
                    let _ = client.batch_execute("ROLLBACK").await;
                    return Err(format!("Unknown primary key column: {}", key.column));
                }
            };
            params.push(key.value);
            let param_idx = params.len();
            where_parts.push(format!(
                "{} = CAST(${param_idx} AS {pk_type})",
                quote_ident(&key.column)
            ));
        }

        let sql = format!(
            "UPDATE {qualified_table} SET {set_clause} WHERE {}",
            where_parts.join(" AND ")
        );

        let param_refs: Vec<&(dyn tokio_postgres::types::ToSql + Sync)> = params
            .iter()
            .map(|p| p as &(dyn tokio_postgres::types::ToSql + Sync))
            .collect();

        match client.execute(&sql, &param_refs).await {
            Ok(count) => updated_rows += count,
            Err(e) => {
                let _ = client.batch_execute("ROLLBACK").await;
                return Err(format!("Update failed (rolled back): {e}"));
            }
        }
    }

    client
        .batch_execute("COMMIT")
        .await
        .map_err(|e| format_pg_error("Failed to commit transaction", &e))?;

    Ok(CommitEditsResult {
        updated_rows,
        execution_time_ms: started.elapsed().as_secs_f64() * 1000.0,
    })
}

#[tauri::command]
pub async fn execute_query(
    sql: String,
    state: State<'_, PgState>,
) -> Result<ScriptExecutionResult, String> {
    let trimmed = sql.trim();
    if trimmed.is_empty() {
        return Err("Query cannot be empty.".to_string());
    }

    let client = get_active_client(&state).await?;
    let started = Instant::now();

    let messages = client
        .simple_query(trimmed)
        .await
        .map_err(|e| format_pg_error("Query error", &e))?;

    let execution_time_ms = started.elapsed().as_secs_f64() * 1000.0;

    let mut results: Vec<StatementResult> = Vec::new();
    let mut columns: Vec<ColumnMeta> = Vec::new();
    let mut rows: Vec<Vec<Value>> = Vec::new();

    for message in messages {
        match message {
            SimpleQueryMessage::RowDescription(cols) => {
                columns = cols
                    .iter()
                    .map(|c| ColumnMeta {
                        name: c.name().to_string(),
                        data_type: "text".to_string(),
                    })
                    .collect();
            }
            SimpleQueryMessage::Row(row) => {
                if columns.is_empty() {
                    columns = row
                        .columns()
                        .iter()
                        .map(|c| ColumnMeta {
                            name: c.name().to_string(),
                            data_type: "text".to_string(),
                        })
                        .collect();
                }
                let values = (0..row.len())
                    .map(|idx| match row.get(idx) {
                        Some(val) => Value::String(val.to_string()),
                        None => Value::Null,
                    })
                    .collect();
                rows.push(values);
            }
            SimpleQueryMessage::CommandComplete(count) => {
                let byte_size = serde_json::to_vec(&rows).map(|b| b.len()).unwrap_or(0);
                let row_count = rows.len();
                results.push(StatementResult {
                    statement_index: results.len() + 1,
                    columns: std::mem::take(&mut columns),
                    rows: std::mem::take(&mut rows),
                    stats: QueryStats {
                        row_count,
                        affected_rows: Some(count),
                        byte_size,
                        execution_time_ms,
                    },
                });
            }
            _ => {}
        }
    }

    if !columns.is_empty() || !rows.is_empty() {
        let byte_size = serde_json::to_vec(&rows).map(|b| b.len()).unwrap_or(0);
        let row_count = rows.len();
        results.push(StatementResult {
            statement_index: results.len() + 1,
            columns,
            rows,
            stats: QueryStats {
                row_count,
                affected_rows: None,
                byte_size,
                execution_time_ms,
            },
        });
    }

    let total_row_count: usize = results.iter().map(|r| r.stats.row_count).sum();
    let total_byte_size: usize = results.iter().map(|r| r.stats.byte_size).sum();
    let total_affected: u64 = results.iter().filter_map(|r| r.stats.affected_rows).sum();
    let has_affected = results.iter().any(|r| r.stats.affected_rows.is_some());

    Ok(ScriptExecutionResult {
        results,
        stats: QueryStats {
            row_count: total_row_count,
            affected_rows: if has_affected {
                Some(total_affected)
            } else {
                None
            },
            byte_size: total_byte_size,
            execution_time_ms,
        },
    })
}

#[tauri::command]
pub async fn explain_query(
    sql: String,
    state: State<'_, PgState>,
) -> Result<ExplainResult, String> {
    let clean_sql = sql.trim().trim_end_matches(';').trim();
    if clean_sql.is_empty() {
        return Err("Query cannot be empty.".to_string());
    }

    let explain_sql = if clean_sql.to_ascii_uppercase().starts_with("EXPLAIN") {
        clean_sql.to_string()
    } else {
        format!("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) {clean_sql}")
    };

    let client = get_active_client(&state).await?;
    let started = Instant::now();

    let row = client
        .query_one(&explain_sql, &[])
        .await
        .map_err(|e| format_pg_error("EXPLAIN error", &e))?;

    let execution_time_ms = started.elapsed().as_secs_f64() * 1000.0;
    let plan_json: Value = row
        .try_get(0)
        .map_err(|e| format_pg_error("Failed to read EXPLAIN JSON", &e))?;

    let top = plan_json.as_array().and_then(|arr| arr.first());
    let planning_time_ms = top
        .and_then(|obj| obj.get("Planning Time"))
        .and_then(Value::as_f64);
    let actual_execution_time_ms = top
        .and_then(|obj| obj.get("Execution Time"))
        .and_then(Value::as_f64);

    Ok(ExplainResult {
        plan_json,
        execution_time_ms,
        planning_time_ms,
        actual_execution_time_ms,
    })
}

#[tauri::command]
pub async fn list_server_activity(
    state: State<'_, PgState>,
) -> Result<Vec<ActivitySession>, String> {
    let client = get_active_client(&state).await?;

    let rows = client
        .query(
            "SELECT
                pid,
                COALESCE(usename, '')::text AS usename,
                COALESCE(datname, '')::text AS datname,
                COALESCE(application_name, '')::text AS application_name,
                COALESCE(state, 'unknown')::text AS state,
                wait_event::text AS wait_event,
                COALESCE(
                    EXTRACT(EPOCH FROM (clock_timestamp() - COALESCE(query_start, xact_start, backend_start))) * 1000.0,
                    0.0
                )::double precision AS duration_ms,
                COALESCE(query, '')::text AS query
             FROM pg_catalog.pg_stat_activity
             WHERE pid <> pg_backend_pid()
               AND backend_type = 'client backend'
             ORDER BY (state = 'active') DESC, duration_ms DESC
             LIMIT 100",
            &[],
        )
        .await
        .map_err(|e| format_pg_error("Failed to query pg_stat_activity", &e))?;

    let sessions = rows
        .into_iter()
        .map(|row| ActivitySession {
            pid: row.get(0),
            usename: row.get(1),
            datname: row.get(2),
            application_name: row.get(3),
            state: row.get(4),
            wait_event: row.get(5),
            duration_ms: row.get(6),
            query: row.get(7),
        })
        .collect();

    Ok(sessions)
}

#[tauri::command]
pub async fn cancel_backend_query(pid: i32, state: State<'_, PgState>) -> Result<bool, String> {
    let client = get_active_client(&state).await?;
    let row = client
        .query_one("SELECT pg_catalog.pg_cancel_backend($1)", &[&pid])
        .await
        .map_err(|e| format_pg_error(&format!("Failed to cancel query for PID {pid}"), &e))?;
    let cancelled: bool = row.get(0);
    Ok(cancelled)
}
