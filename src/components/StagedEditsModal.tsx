import { Check, Code2, Trash2, X } from "lucide-react";
import type { KeyValueInput } from "@/lib/tauri";

export interface StagedEdit {
  id: string;
  rowIndex: number;
  columnIndex: number;
  columnName: string;
  dataType: string;
  originalValue: unknown;
  newValue: string | null;
  keys: KeyValueInput[];
}

interface StagedEditsModalProps {
  schema: string;
  table: string;
  edits: StagedEdit[];
  isCommitting: boolean;
  onRemoveEdit: (id: string) => void;
  onDiscardAll: () => void;
  onCommit: () => Promise<void>;
  onClose: () => void;
}

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

function formatSqlLiteral(value: string | null): string {
  if (value === null) {
    return "NULL";
  }
  return `'${value.replace(/'/g, "''")}'`;
}

function formatPreviewValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

export function buildUpdateSqlPreview(
  schema: string,
  table: string,
  edits: StagedEdit[],
): string {
  const qualified = `${quoteIdent(schema)}.${quoteIdent(table)}`;
  const statements = edits.map((edit) => {
    const whereClause = edit.keys
      .map((k) => `${quoteIdent(k.column)} = ${formatSqlLiteral(k.value)}`)
      .join(" AND ");
    return `UPDATE ${qualified}\nSET ${quoteIdent(edit.columnName)} = ${formatSqlLiteral(edit.newValue)}\nWHERE ${whereClause};`;
  });
  return ["BEGIN;", ...statements, "COMMIT;"].join("\n\n");
}

export function StagedEditsModal({
  schema,
  table,
  edits,
  isCommitting,
  onRemoveEdit,
  onDiscardAll,
  onCommit,
  onClose,
}: StagedEditsModalProps) {
  const sqlPreview = buildUpdateSqlPreview(schema, table, edits);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-subtle bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-subtle bg-app px-5 py-3">
          <div className="flex items-center gap-2 font-semibold text-primary">
            <Code2 className="h-4 w-4 text-accent-text" />
            <span>
              Staged Edits ({edits.length}) · {schema}.{table}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staged edits modal"
            className="rounded p-1 text-muted transition hover:bg-elevated hover:text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5 text-xs">
          {/* Diff List */}
          <div className="flex flex-col gap-1.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Pending Cell Changes
            </h3>
            {edits.map((edit) => (
              <div
                key={edit.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-subtle bg-app px-3 py-2 font-mono"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="text-muted">Row #{edit.rowIndex + 1}</span>
                  <span className="font-semibold text-accent-text">
                    {edit.columnName}
                  </span>
                  <span className="max-w-44 truncate rounded bg-elevated px-1.5 py-0.5 text-error line-through">
                    {formatPreviewValue(edit.originalValue)}
                  </span>
                  <span className="text-muted">→</span>
                  <span className="max-w-44 truncate rounded bg-accent-soft px-1.5 py-0.5 text-connected">
                    {edit.newValue === null ? "NULL" : edit.newValue}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveEdit(edit.id)}
                  aria-label="Remove staged edit"
                  className="rounded p-1 text-muted transition hover:text-error"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* SQL Diff Preview */}
          <div className="flex flex-col gap-1.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              SQL Preview (Parameterized Transaction)
            </h3>
            <pre className="overflow-x-auto rounded-lg border border-subtle bg-editor p-3 font-mono text-[11px] leading-6 text-grid-cell select-text">
              {sqlPreview}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-subtle bg-app px-5 py-3">
          <button
            type="button"
            onClick={onDiscardAll}
            disabled={isCommitting}
            className="rounded-md border border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:text-error disabled:opacity-50"
          >
            Discard All
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:text-primary"
            >
              Keep Editing
            </button>
            <button
              type="button"
              onClick={() => void onCommit()}
              disabled={isCommitting || edits.length === 0}
              className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{isCommitting ? "Committing..." : "Commit Changes"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
