import { useState } from "react";
import { RotateCcw, Settings, X } from "lucide-react";
import {
  DEFAULT_EDITOR_FONT_SIZE,
  DEFAULT_PAGE_SIZE,
  SLOW_QUERY_THRESHOLD_MS,
  type AppSettings,
} from "@/lib/tauri";

interface SettingsModalProps {
  settings: AppSettings;
  onSave: (nextSettings: AppSettings) => Promise<void>;
  onClose: () => void;
}

const MIN_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 500;
const PAGE_SIZE_PRESETS = [25, 50, 100, 250, 500];

const MIN_SLOW_MS = 50;
const MAX_SLOW_MS = 30000;
const SLOW_MS_PRESETS = [100, 250, 500, 1000, 2500];

const MIN_EDITOR_FONT_SIZE = 10;
const MAX_EDITOR_FONT_SIZE = 28;
const EDITOR_FONT_SIZE_PRESETS = [11, 12, 13, 14, 16, 18];

export function SettingsModal({
  settings,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [pageSizeInput, setPageSizeInput] = useState(
    String(settings.defaultPageSize),
  );
  const [slowThresholdInput, setSlowThresholdInput] = useState(
    String(settings.slowQueryThresholdMs),
  );
  const [editorFontSizeInput, setEditorFontSizeInput] = useState(
    String(settings.editorFontSize ?? DEFAULT_EDITOR_FONT_SIZE),
  );
  const [autoRowSpacing, setAutoRowSpacing] = useState(
    settings.autoRowSpacing ?? true,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleResetDefaults = () => {
    setPageSizeInput(String(DEFAULT_PAGE_SIZE));
    setSlowThresholdInput(String(SLOW_QUERY_THRESHOLD_MS));
    setEditorFontSizeInput(String(DEFAULT_EDITOR_FONT_SIZE));
    setAutoRowSpacing(true);
    setValidationError(null);
  };

  const handleSave = async () => {
    const parsedPageSize = Number.parseInt(pageSizeInput, 10);
    if (
      Number.isNaN(parsedPageSize) ||
      parsedPageSize < MIN_PAGE_SIZE ||
      parsedPageSize > MAX_PAGE_SIZE
    ) {
      setValidationError(
        `Default page size must be between ${MIN_PAGE_SIZE} and ${MAX_PAGE_SIZE}.`,
      );
      return;
    }

    const parsedSlowMs = Number.parseFloat(slowThresholdInput);
    if (
      Number.isNaN(parsedSlowMs) ||
      parsedSlowMs < MIN_SLOW_MS ||
      parsedSlowMs > MAX_SLOW_MS
    ) {
      setValidationError(
        `Slow-query threshold must be between ${MIN_SLOW_MS} ms and ${MAX_SLOW_MS} ms.`,
      );
      return;
    }

    const parsedFontSize = Number.parseInt(editorFontSizeInput, 10);
    if (
      Number.isNaN(parsedFontSize) ||
      parsedFontSize < MIN_EDITOR_FONT_SIZE ||
      parsedFontSize > MAX_EDITOR_FONT_SIZE
    ) {
      setValidationError(
        `Editor font size must be between ${MIN_EDITOR_FONT_SIZE} px and ${MAX_EDITOR_FONT_SIZE} px.`,
      );
      return;
    }

    setIsSaving(true);
    setValidationError(null);
    try {
      await onSave({
        ...settings,
        defaultPageSize: parsedPageSize,
        slowQueryThresholdMs: parsedSlowMs,
        editorFontSize: parsedFontSize,
        autoRowSpacing,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-xl border border-subtle bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-subtle bg-app px-5 py-3">
          <div className="flex items-center gap-2 font-semibold text-primary">
            <Settings className="h-4 w-4 text-accent-text" />
            <span>Settings</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded p-1 text-muted transition hover:bg-elevated hover:text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-col gap-5 p-5 text-xs">
          {/* Default Page Size */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="pebble-page-size"
                className="font-semibold text-primary"
              >
                Default Page Size
              </label>
              <span className="text-[11px] text-muted">
                {MIN_PAGE_SIZE}–{MAX_PAGE_SIZE} rows
              </span>
            </div>
            <input
              id="pebble-page-size"
              type="number"
              min={MIN_PAGE_SIZE}
              max={MAX_PAGE_SIZE}
              value={pageSizeInput}
              onChange={(e) => setPageSizeInput(e.target.value)}
              className="rounded border border-subtle bg-app px-3 py-1.5 font-mono text-primary outline-none focus:border-accent"
            />
            <div className="flex flex-wrap gap-1.5">
              {PAGE_SIZE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPageSizeInput(String(preset))}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                    pageSizeInput === String(preset)
                      ? "bg-accent-soft text-accent-text"
                      : "border border-subtle bg-app text-muted hover:text-primary"
                  }`}
                >
                  {preset} rows
                </button>
              ))}
            </div>
          </div>

          {/* Slow-Query Threshold */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="pebble-slow-ms"
                className="font-semibold text-primary"
              >
                Slow-Query Warning Threshold (ms)
              </label>
              <span className="text-[11px] text-muted">
                {MIN_SLOW_MS}–{MAX_SLOW_MS} ms
              </span>
            </div>
            <input
              id="pebble-slow-ms"
              type="number"
              min={MIN_SLOW_MS}
              max={MAX_SLOW_MS}
              step={50}
              value={slowThresholdInput}
              onChange={(e) => setSlowThresholdInput(e.target.value)}
              className="rounded border border-subtle bg-app px-3 py-1.5 font-mono text-primary outline-none focus:border-accent"
            />
            <div className="flex flex-wrap gap-1.5">
              {SLOW_MS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSlowThresholdInput(String(preset))}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                    slowThresholdInput === String(preset)
                      ? "bg-accent-soft text-accent-text"
                      : "border border-subtle bg-app text-muted hover:text-primary"
                  }`}
                >
                  {preset} ms
                </button>
              ))}
            </div>
          </div>

          {/* Editor Font Size */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="pebble-editor-font-size"
                className="font-semibold text-primary"
              >
                SQL Editor Font Size (px)
              </label>
              <span className="text-[11px] text-muted">
                {MIN_EDITOR_FONT_SIZE}–{MAX_EDITOR_FONT_SIZE} px (Cmd/Ctrl + / -)
              </span>
            </div>
            <input
              id="pebble-editor-font-size"
              type="number"
              min={MIN_EDITOR_FONT_SIZE}
              max={MAX_EDITOR_FONT_SIZE}
              value={editorFontSizeInput}
              onChange={(e) => setEditorFontSizeInput(e.target.value)}
              className="rounded border border-subtle bg-app px-3 py-1.5 font-mono text-primary outline-none focus:border-accent"
            />
            <div className="flex flex-wrap gap-1.5">
              {EDITOR_FONT_SIZE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEditorFontSizeInput(String(preset))}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                    editorFontSizeInput === String(preset)
                      ? "bg-accent-soft text-accent-text"
                      : "border border-subtle bg-app text-muted hover:text-primary"
                  }`}
                >
                  {preset} px
                </button>
              ))}
            </div>
          </div>

          {/* Auto Row Spacing */}
          <div className="flex items-center justify-between gap-4 rounded-lg border border-subtle bg-app px-3 py-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-primary">
                Auto Row Spacing
              </span>
              <span className="text-[11px] text-muted">
                Compact rows automatically when results overflow vertically.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoRowSpacing}
              aria-label="Toggle auto row spacing"
              onClick={() => setAutoRowSpacing((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                autoRowSpacing
                  ? "border-accent bg-accent"
                  : "border-subtle bg-elevated"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform ${
                  autoRowSpacing
                    ? "translate-x-4 bg-on-accent"
                    : "translate-x-0.5 bg-muted"
                }`}
              />
            </button>
          </div>

          {validationError && (
            <div className="rounded border border-subtle bg-elevated px-3 py-2 text-error">
              {validationError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-subtle bg-app px-5 py-3">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="flex items-center gap-1.5 rounded-md border border-subtle bg-surface px-2.5 py-1.5 text-xs font-medium text-muted transition hover:text-primary"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:text-primary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-50"
            >
              {isSaving ? "Saving..." : "Save Settings"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
