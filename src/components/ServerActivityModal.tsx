import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Ban,
  Clock,
  Pause,
  Play,
  RefreshCw,
  X,
} from "lucide-react";
import {
  cancelBackendQuery,
  formatDuration,
  isTauriRuntime,
  listServerActivity,
  type ActivitySession,
} from "@/lib/tauri";

interface ServerActivityModalProps {
  slowQueryThresholdMs: number;
  onClose: () => void;
}

const POLL_INTERVAL_MS = 2500;

export function ServerActivityModal({
  slowQueryThresholdMs,
  onClose,
}: ServerActivityModalProps) {
  const [sessions, setSessions] = useState<ActivitySession[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [cancellingPid, setCancellingPid] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchActivity = useCallback(async () => {
    if (!isTauriRuntime()) {
      setErrorMessage(
        "Server activity requires the Tauri desktop runtime (run `npm run tauri dev`).",
      );
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await listServerActivity();
      setSessions(data);
      setLastUpdated(new Date());
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchActivity();
  }, [fetchActivity]);

  useEffect(() => {
    if (isPaused) {
      return;
    }
    const timer = window.setInterval(() => {
      void fetchActivity();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPaused, fetchActivity]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleCancelQuery = async (pid: number) => {
    setCancellingPid(pid);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const cancelled = await cancelBackendQuery(pid);
      if (cancelled) {
        setStatusMessage(`Sent cancel signal to backend PID ${pid}.`);
      } else {
        setStatusMessage(
          `Could not cancel PID ${pid} (query may have already finished or requires higher privileges).`,
        );
      }
      await fetchActivity();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setCancellingPid(null);
    }
  };

  const activeCount = sessions.filter((s) => s.state === "active").length;
  const idleInTxCount = sessions.filter((s) =>
    s.state.startsWith("idle in transaction"),
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-subtle bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-subtle px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 text-accent-text" />
            <div>
              <h2 className="text-sm font-semibold text-primary">
                Server Activity
              </h2>
              <p className="text-[11px] text-muted">
                Live backends from{" "}
                <span className="font-mono">pg_stat_activity</span>
                {lastUpdated && (
                  <span className="ml-2 tabular-nums">
                    · Updated {lastUpdated.toLocaleTimeString()}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPaused((prev) => !prev)}
              className="flex items-center gap-1.5 rounded-md border border-subtle bg-app px-2.5 py-1 text-xs font-medium text-muted transition hover:border-accent hover:text-primary"
            >
              {isPaused ? (
                <>
                  <Play className="h-3 w-3 text-connected" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="h-3 w-3 text-accent-text" />
                  <span>Pause</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void fetchActivity()}
              disabled={isLoading}
              className="flex items-center gap-1.5 rounded-md border border-subtle bg-app px-2.5 py-1 text-xs font-medium text-muted transition hover:border-accent hover:text-primary disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close server activity"
              className="rounded-md p-1 text-muted transition hover:bg-elevated hover:text-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="flex flex-wrap items-center gap-4 border-b border-subtle bg-app px-5 py-2 text-xs text-muted tabular-nums">
          <span>
            <strong className="font-semibold text-primary">
              {sessions.length}
            </strong>{" "}
            client backends
          </span>
          <span>
            <strong className="font-semibold text-connected">
              {activeCount}
            </strong>{" "}
            active
          </span>
          {idleInTxCount > 0 && (
            <span>
              <strong className="font-semibold text-warning">
                {idleInTxCount}
              </strong>{" "}
              idle in transaction
            </span>
          )}
          <span className="ml-auto text-[11px]">
            {isPaused ? "Auto-refresh paused" : "Polling every 2.5s"}
          </span>
        </div>

        {/* Feedback Banners */}
        {errorMessage && (
          <div className="border-b border-subtle bg-elevated px-5 py-2 font-mono text-xs text-error select-text">
            {errorMessage}
          </div>
        )}
        {statusMessage && (
          <div className="border-b border-subtle bg-accent-soft px-5 py-2 text-xs text-accent-text">
            {statusMessage}
          </div>
        )}

        {/* Sessions List */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-editor p-4">
          {sessions.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-xs text-muted">
              {isLoading
                ? "Loading server activity..."
                : "No other client backend sessions active."}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {sessions.map((session) => {
                const isActive = session.state === "active";
                const isIdleInTx = session.state.startsWith(
                  "idle in transaction",
                );
                const isSlow =
                  isActive && session.durationMs >= slowQueryThresholdMs;

                return (
                  <div
                    key={session.pid}
                    className={`rounded-lg border p-3 transition ${
                      isSlow
                        ? "border-warning/60 bg-surface"
                        : "border-subtle bg-surface"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded bg-app px-2 py-0.5 font-mono text-[11px] font-semibold text-primary tabular-nums">
                          PID {session.pid}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            isActive
                              ? "bg-accent-soft text-connected"
                              : isIdleInTx
                                ? "bg-elevated text-warning"
                                : "bg-app text-muted"
                          }`}
                        >
                          {session.state}
                        </span>
                        {session.waitEvent && (
                          <span className="rounded bg-elevated px-2 py-0.5 font-mono text-[10px] text-muted">
                            wait: {session.waitEvent}
                          </span>
                        )}
                        <span className="text-muted">
                          {session.usename || "unknown"}@
                          {session.datname || "postgres"}
                        </span>
                        {session.applicationName && (
                          <span className="rounded bg-app px-1.5 py-0.5 text-[10px] text-muted">
                            {session.applicationName}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`flex items-center gap-1 font-mono text-xs tabular-nums ${
                            isSlow ? "font-semibold text-warning" : "text-muted"
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          <span>{formatDuration(session.durationMs)}</span>
                        </span>

                        {isActive && (
                          <button
                            type="button"
                            onClick={() => void handleCancelQuery(session.pid)}
                            disabled={cancellingPid === session.pid}
                            className="flex items-center gap-1 rounded-md border border-subtle bg-app px-2.5 py-1 text-[11px] font-medium text-error transition hover:border-error hover:bg-elevated disabled:opacity-50"
                          >
                            <Ban className="h-3 w-3" />
                            <span>
                              {cancellingPid === session.pid
                                ? "Cancelling..."
                                : "Cancel"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {session.query && (
                      <pre className="mt-2 max-h-28 overflow-auto rounded border border-subtle bg-app p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-primary select-text">
                        {session.query}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
