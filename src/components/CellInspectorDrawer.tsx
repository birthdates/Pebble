import { useMemo, useState } from "react";
import { Braces, Check, Copy, FileText, X } from "lucide-react";

export interface InspectedCell {
  columnName: string;
  dataType: string;
  rowIndex: number;
  value: unknown;
}

interface CellInspectorDrawerProps {
  cell: InspectedCell;
  onClose: () => void;
}

function tryParseJson(value: unknown): {
  isJson: boolean;
  pretty: string;
  raw: string;
} {
  if (value === null || value === undefined) {
    return { isJson: false, pretty: "NULL", raw: "NULL" };
  }

  if (typeof value === "object") {
    return {
      isJson: true,
      pretty: JSON.stringify(value, null, 2),
      raw: JSON.stringify(value),
    };
  }

  const raw = String(value);
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return {
        isJson: true,
        pretty: JSON.stringify(parsed, null, 2),
        raw,
      };
    } catch {
      return { isJson: false, pretty: raw, raw };
    }
  }

  return { isJson: false, pretty: raw, raw };
}

export function CellInspectorDrawer({
  cell,
  onClose,
}: CellInspectorDrawerProps) {
  const isNull = cell.value === null || cell.value === undefined;
  const parsed = useMemo(() => tryParseJson(cell.value), [cell.value]);
  const [formatMode, setFormatMode] = useState<"pretty" | "raw">("pretty");
  const [copied, setCopied] = useState(false);

  const displayedText =
    parsed.isJson && formatMode === "pretty" ? parsed.pretty : parsed.raw;

  const byteLength = useMemo(
    () => new TextEncoder().encode(displayedText).length,
    [displayedText],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(isNull ? "" : displayedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      console.error("Failed to copy cell value:", err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
      <aside className="flex h-full w-full max-w-lg flex-col border-l border-subtle bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-subtle bg-app px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-semibold text-primary">
              {cell.columnName}
            </span>
            <span className="rounded bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent-text">
              {cell.dataType}
            </span>
            <span className="text-[11px] text-muted tabular-nums">
              Row #{cell.rowIndex + 1}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cell inspector"
            className="rounded p-1 text-muted transition hover:bg-elevated hover:text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-between border-b border-subtle bg-surface px-4 py-2 text-xs">
          <div className="flex items-center gap-2 text-[11px] text-muted tabular-nums">
            <span>{displayedText.length} chars</span>
            <span>·</span>
            <span>{byteLength} bytes</span>
          </div>

          <div className="flex items-center gap-2">
            {parsed.isJson && (
              <div className="flex items-center rounded border border-subtle bg-app p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setFormatMode("pretty")}
                  className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
                    formatMode === "pretty"
                      ? "bg-accent-soft text-accent-text"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  <Braces className="h-3 w-3" />
                  <span>Pretty JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormatMode("raw")}
                  className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
                    formatMode === "raw"
                      ? "bg-accent-soft text-accent-text"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  <FileText className="h-3 w-3" />
                  <span>Raw</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="flex items-center gap-1 rounded border border-subtle bg-app px-2.5 py-1 text-[11px] font-medium text-muted transition hover:border-accent hover:text-primary"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-connected" />
                  <span className="text-connected">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto bg-editor p-4 select-text">
          {isNull ? (
            <span className="inline-block rounded bg-elevated px-2.5 py-1 font-mono text-xs italic text-null-badge">
              NULL
            </span>
          ) : (
            <pre className="font-mono text-xs leading-6 text-grid-cell whitespace-pre-wrap break-words">
              {displayedText}
            </pre>
          )}
        </div>
      </aside>
    </div>
  );
}
