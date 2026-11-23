import { invoke } from "@tauri-apps/api/core";

export const DEFAULT_HOST = "localhost";
export const DEFAULT_PORT = 5432;
export const DEFAULT_SSH_PORT = 22;
export const DEFAULT_USER = "postgres";
export const DEFAULT_DATABASE = "postgres";
export const DEFAULT_PAGE_SIZE = 50;
export const SLOW_QUERY_THRESHOLD_MS = 500;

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

export interface QueryResult {
  columns: ColumnMeta[];
  rows: unknown[][];
  stats: QueryStats;
}

export interface PaginatedTableResult {
  schema: string;
  table: string;
  page: number;
  pageSize: number;
  estimatedTotalRows: number;
  columns: ColumnMeta[];
  rows: unknown[][];
  stats: QueryStats;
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

export async function executeQuery(sql: string): Promise<QueryResult> {
  return invoke<QueryResult>("execute_query", { sql });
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
