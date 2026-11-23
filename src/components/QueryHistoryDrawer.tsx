import { useMemo, useState } from "react";
import {
  Clock,
  FileCode2,
  HardDrive,
  History,
  Play,
  Rows3,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  formatBytes,
  formatDuration,
  type QueryHistoryEntry,
} from "@/lib/tauri";

interface QueryHistoryDrawerProps {
  entries: QueryHistoryEntry[];
  slowQueryThresholdMs: number;
  onLoadSql: (sql: string) => void;
  onRunSql: (sql: string) => void;
  onClearHistory: () => Promise<void>;
  onClose: () => void;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function QueryHistoryDrawer({
  entries,
  slowQueryThresholdMs,
  onLoadSql,
  onRunSql,
  onClearHistory,
  onClose,
}: QueryHistoryDrawerProps) {
  const [search, setSearch] = useState("");
  const [isClearing, setIsClearing] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return entries;
    }
    return entries.filter(
      (entry) =>
        entry.sql.toLowerCase().includes(q) ||
        entry.connectionLabel.toLowerCase().includes(q),
    );
  }, [entries, search]);

  const handleClear = async () => {
    setIsClearing(true);
    try {
      await onClearHistory();
    } finally {
      setIsClearing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
      <aside className="flex h-full w-full max-w-md flex-col border-l border-subtle bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-subtle bg-app px-4 py-3">
          <div className="flex items-center gap-2 font-semibold text-primary">
            <History className="h-4 w-4 text-accent-text" />
            <span>Query History</span>
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-text tabular-nums">
              {entries.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClear()}
                disabled={isClearing}
                className="flex items-center gap-1 rounded border border-subtle bg-surface px-2 py-1 text-[11px] font-medium text-muted transition hover:text-error disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close query history"
              className="rounded p-1 text-muted transition hover:bg-elevated hover:text-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="border-b border-subtle bg-surface px-4 py-2.5">
          <div className="flex items-center gap-2 rounded-md border border-subtle bg-app px-2.5 py-1.5 text-xs">
            <Search className="h-3.5 w-3.5 text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by SQL or connection..."
              className="w-full bg-transparent text-primary outline-none placeholder:text-muted"
            />
          </div>
        </div>

        {/* History List */}
        <div className="flex-1 overflow-y-auto p-3">
          {filtered.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-xs text-muted">
              {entries.length === 0
                ? "No executed queries recorded yet."
                : "No queries match your filter."}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {filtered.map((entry) => {
                const isError = entry.status === "error";
                const isSlow = entry.executionTimeMs >= slowQueryThresholdMs;

                return (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-2 rounded-lg border border-subtle bg-app p-3 text-xs"
                  >
                    {/* Meta Header */}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            isError ? "bg-error" : "bg-connected"
                          }`}
                        />
                        <span className="truncate font-medium text-primary">
                          {entry.connectionLabel}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatTimestamp(entry.executedAt)}
                      </span>
                    </div>

                    {/* SQL Preview */}
                    <pre className="max-h-24 overflow-hidden rounded border border-subtle bg-editor px-2.5 py-2 font-mono text-[11px] leading-5 text-grid-cell whitespace-pre-wrap break-words select-text">
                      {entry.sql}
                    </pre>

                    {isError && entry.errorMessage && (
                      <div className="truncate font-mono text-[11px] text-error">
                        {entry.errorMessage}
                      </div>
                    )}

                    {/* Telemetry & Actions */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-3 text-[11px] text-muted tabular-nums">
                        <span className="flex items-center gap-1">
                          <Rows3 className="h-3 w-3 text-accent-text" />
                          <span>
                            {entry.affectedRows !== null &&
                            entry.rowCount === 0
                              ? `${entry.affectedRows} affected`
                              : `${entry.rowCount} rows`}
                          </span>
                        </span>
                        <span className="flex items-center gap-1">
                          <HardDrive className="h-3 w-3" />
                          <span>{formatBytes(entry.byteSize)}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock
                            className={`h-3 w-3 ${
                              isSlow ? "text-warning" : "text-connected"
                            }`}
                          />
                          <span className={isSlow ? "text-warning" : undefined}>
                            {formatDuration(entry.executionTimeMs)}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadSql(entry.sql);
                            onClose();
                          }}
                          className="flex items-center gap-1 rounded border border-subtle bg-surface px-2 py-1 text-[11px] font-medium text-muted transition hover:text-primary"
                        >
                          <FileCode2 className="h-3 w-3" />
                          <span>Load</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onRunSql(entry.sql);
                            onClose();
                          }}
                          className="flex items-center gap-1 rounded bg-accent px-2 py-1 text-[11px] font-semibold text-on-accent transition hover:opacity-90"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          <span>Run</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
