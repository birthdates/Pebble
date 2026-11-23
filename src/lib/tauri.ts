import { invoke } from "@tauri-apps/api/core";
import type { ThemeDefinition } from "@/lib/themes";

export const DEFAULT_HOST = "localhost";
export const DEFAULT_PORT = 5432;
export const DEFAULT_SSH_PORT = 22;
export const DEFAULT_USER = "postgres";
export const DEFAULT_DATABASE = "postgres";
export const DEFAULT_PAGE_SIZE = 50;
export const SLOW_QUERY_THRESHOLD_MS = 500;
export const DEFAULT_EDITOR_FONT_SIZE = 13;
export const DEFAULT_ACTIVE_THEME_ID = "pebble-dark";

export type SslMode = "disable" | "prefer" | "require";

export interface SshTunnelConfig {
  enabled: boolean;
  host?: string;
  port?: number;
  user?: string;
  privateKeyPath?: string;
}

export interface ConnectConfig {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  sslMode?: SslMode;
  sshTunnel?: SshTunnelConfig;
}

export interface ConnectionStatus {
  connected: boolean;
  label: string;
  serverVersion: string | null;
  sslActive: boolean;
  sshActive: boolean;
}

export interface TableInfo {
  schema: string;
  name: string;
  estimatedRows: number;
  columns: string[];
}

export interface ColumnMeta {
  name: string;
  dataType: string;
}

export interface QueryStats {
  rowCount: number;
  affectedRows: number | null;
  byteSize: number;
  executionTimeMs: number;
}

export interface StatementResult {
  statementIndex: number;
  columns: ColumnMeta[];
  rows: unknown[][];
  stats: QueryStats;
}

export interface ScriptExecutionResult {
  results: StatementResult[];
  stats: QueryStats;
}

export interface PlanNode {
  "Node Type": string;
  "Relation Name"?: string;
  Alias?: string;
  "Index Name"?: string;
  "Startup Cost"?: number;
  "Total Cost"?: number;
  "Plan Rows"?: number;
  "Actual Startup Time"?: number;
  "Actual Total Time"?: number;
  "Actual Rows"?: number;
  "Actual Loops"?: number;
  "Shared Hit Blocks"?: number;
  "Shared Read Blocks"?: number;
  Filter?: string;
  "Index Cond"?: string;
  "Hash Cond"?: string;
  "Sort Key"?: string[];
  Plans?: PlanNode[];
}

export interface ExplainPlanRoot {
  Plan: PlanNode;
  "Planning Time"?: number;
  "Execution Time"?: number;
}

export interface ExplainResult {
  planJson: unknown;
  executionTimeMs: number;
  planningTimeMs: number | null;
  actualExecutionTimeMs: number | null;
}

export interface PaginatedTableResult {
  schema: string;
  table: string;
  page: number;
  pageSize: number;
  estimatedTotalRows: number;
  primaryKeyColumns: string[];
  columns: ColumnMeta[];
  rows: unknown[][];
  stats: QueryStats;
}

export interface KeyValueInput {
  column: string;
  value: string;
}

export interface CellEditInput {
  keys: KeyValueInput[];
  columnName: string;
  newValue: string | null;
}

export interface CommitEditsResult {
  updatedRows: number;
  executionTimeMs: number;
}

export interface ActivitySession {
  pid: number;
  usename: string;
  datname: string;
  applicationName: string;
  state: string;
  waitEvent: string | null;
  durationMs: number;
  query: string;
}

export interface SavedConnection {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  database: string;
  sslMode: SslMode;
  sshTunnel?: SshTunnelConfig | null;
  createdAt: string;
}

export interface RecentConnection {
  id: string;
  label: string;
  host: string;
  port: number;
  user: string;
  database: string;
  sslMode: SslMode;
  sshTunnel?: SshTunnelConfig | null;
  lastConnectedAt: string;
}

export interface QueryHistoryEntry {
  id: string;
  sql: string;
  connectionLabel: string;
  rowCount: number;
  affectedRows: number | null;
  byteSize: number;
  executionTimeMs: number;
  status: "success" | "error";
  errorMessage?: string | null;
  executedAt: string;
}

export interface QueryHistoryInput {
  sql: string;
  connectionLabel: string;
  rowCount: number;
  affectedRows: number | null;
  byteSize: number;
  executionTimeMs: number;
  status: "success" | "error";
  errorMessage?: string | null;
}

export interface AppSettings {
  theme: "dark" | "light";
  activeThemeId: string;
  defaultPageSize: number;
  slowQueryThresholdMs: number;
  autoRowSpacing?: boolean;
  editorFontSize?: number;
  sidebarWidth?: number | null;
  editorHeight?: number | null;
  columnWidths?: Record<string, number>;
}

export interface AppData {
  savedConnections: SavedConnection[];
  recentConnections: RecentConnection[];
  customThemes: ThemeDefinition[];
  queryHistory: QueryHistoryEntry[];
  settings: AppSettings;
}

export interface SaveConnectionInput {
  id?: string;
  name: string;
  host: string;
  port: number;
  user: string;
  database: string;
  sslMode: SslMode;
  sshTunnel?: SshTunnelConfig;
}

export interface RecentConnectionInput {
  host: string;
  port: number;
  user: string;
  database: string;
  sslMode: SslMode;
  sshTunnel?: SshTunnelConfig;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function connectPostgres(
  config: ConnectConfig,
): Promise<ConnectionStatus> {
  return invoke<ConnectionStatus>("connect_postgres", { config });
}

export async function disconnectPostgres(): Promise<void> {
  return invoke<void>("disconnect_postgres");
}

export async function listTables(): Promise<TableInfo[]> {
  return invoke<TableInfo[]>("list_tables");
}

export async function listSshKeys(): Promise<string[]> {
  return invoke<string[]>("list_ssh_keys");
}

export async function queryTablePage(
  schema: string,
  table: string,
  page: number,
  pageSize: number,
): Promise<PaginatedTableResult> {
  return invoke<PaginatedTableResult>("query_table_page", {
    schema,
    table,
    page,
    pageSize,
  });
}

export async function commitTableEdits(
  schema: string,
  table: string,
  edits: CellEditInput[],
): Promise<CommitEditsResult> {
  return invoke<CommitEditsResult>("commit_table_edits", {
    schema,
    table,
    edits,
  });
}

export async function executeQuery(
  sql: string,
): Promise<ScriptExecutionResult> {
  return invoke<ScriptExecutionResult>("execute_query", { sql });
}

export async function explainQuery(sql: string): Promise<ExplainResult> {
  return invoke<ExplainResult>("explain_query", { sql });
}

export async function listServerActivity(): Promise<ActivitySession[]> {
  return invoke<ActivitySession[]>("list_server_activity");
}

export async function cancelBackendQuery(pid: number): Promise<boolean> {
  return invoke<boolean>("cancel_backend_query", { pid });
}

export async function loadAppData(): Promise<AppData> {
  return invoke<AppData>("load_app_data");
}

export async function saveConnection(
  connection: SaveConnectionInput,
): Promise<AppData> {
  return invoke<AppData>("save_connection", { connection });
}

export async function deleteSavedConnection(id: string): Promise<AppData> {
  return invoke<AppData>("delete_saved_connection", { id });
}

export async function recordRecentConnection(
  connection: RecentConnectionInput,
): Promise<AppData> {
  return invoke<AppData>("record_recent_connection", { connection });
}

export async function updateSettings(settings: AppSettings): Promise<AppData> {
  return invoke<AppData>("update_settings", { settings });
}

export async function saveCustomTheme(
  theme: ThemeDefinition,
): Promise<AppData> {
  return invoke<AppData>("save_custom_theme", { theme });
}

export async function deleteCustomTheme(id: string): Promise<AppData> {
  return invoke<AppData>("delete_custom_theme", { id });
}

export async function recordQueryHistory(
  entry: QueryHistoryInput,
): Promise<AppData> {
  return invoke<AppData>("record_query_history", { entry });
}

export async function clearQueryHistory(): Promise<AppData> {
  return invoke<AppData>("clear_query_history");
}

export interface SqlFilePayload {
  path: string;
  name: string;
  content: string;
}

export interface SavedSqlFile {
  path: string;
  name: string;
}

export async function openSqlFile(): Promise<SqlFilePayload | null> {
  return invoke<SqlFilePayload | null>("open_sql_file");
}

export async function saveSqlFile(
  path: string | null,
  content: string,
): Promise<SavedSqlFile | null> {
  return invoke<SavedSqlFile | null>("save_sql_file", { path, content });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(2)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${ms.toFixed(1)} ms`;
  }
  return `${(ms / 1000).toFixed(2)} s`;
}
