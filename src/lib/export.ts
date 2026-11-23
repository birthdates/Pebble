import type { ColumnMeta, TableInfo } from "@/lib/tauri";

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const text =
    typeof value === "object" ? JSON.stringify(value) : String(value);
  if (
    text.includes(",") ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r")
  ) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function serializeToCsv(
  columns: ColumnMeta[],
  rows: unknown[][],
): string {
  const header = columns.map((col) => escapeCsvCell(col.name)).join(",");
  const body = rows.map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(","),
  );
  return [header, ...body].join("\n");
}

export function serializeToJson(
  columns: ColumnMeta[],
  rows: unknown[][],
): string {
  const records = rows.map((row) => {
    const obj: Record<string, unknown> = {};
    for (let i = 0; i < columns.length; i += 1) {
      obj[columns[i].name] = row[i] ?? null;
    }
    return obj;
  });
  return JSON.stringify(records, null, 2);
}

export function buildExportFilename(
  activeTable: TableInfo | null,
  page: number,
  extension: "csv" | "json",
): string {
  if (activeTable) {
    return `${activeTable.schema}_${activeTable.name}_p${page}.${extension}`;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `pebble_query_${stamp}.${extension}`;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
