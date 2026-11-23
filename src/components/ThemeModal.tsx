import { useState } from "react";
import { Check, Copy, Palette, Plus, Trash2, X } from "lucide-react";
import { Select } from "@/components/Select";
import {
  applyThemeToDocument,
  BUILTIN_THEMES,
  type AppUiColors,
  type EditorGridColors,
  type ThemeDefinition,
} from "@/lib/themes";

interface ThemeModalProps {
  activeThemeId: string;
  customThemes: ThemeDefinition[];
  onSelectTheme: (theme: ThemeDefinition) => void;
  onSaveCustomTheme: (theme: ThemeDefinition) => Promise<void>;
  onDeleteCustomTheme: (id: string) => Promise<void>;
  onClose: () => void;
}

const APP_UI_FIELDS: Array<{ key: keyof AppUiColors; label: string }> = [
  { key: "bgApp", label: "App Background" },
  { key: "bgSurface", label: "Surface / Panels" },
  { key: "bgElevated", label: "Elevated / Hover" },
  { key: "borderSubtle", label: "Subtle Borders" },
  { key: "accentPrimary", label: "Primary Accent" },
  { key: "accentOnPrimary", label: "Text on Accent" },
  { key: "accentSoft", label: "Soft Accent Fill" },
  { key: "accentText", label: "Accent Text / Links" },
  { key: "textPrimary", label: "Primary Text" },
  { key: "textMuted", label: "Muted Text" },
];

const EDITOR_GRID_FIELDS: Array<{
  key: keyof EditorGridColors;
  label: string;
}> = [
  { key: "bgEditor", label: "Editor & Grid Canvas" },
  { key: "bgGridHeader", label: "Grid Header" },
  { key: "bgGridRowAlt", label: "Alternating Row" },
  { key: "bgGridRowHover", label: "Row Hover" },
  { key: "textGridCell", label: "Cell Text" },
  { key: "textNullBadge", label: "NULL Badge Text" },
  { key: "statusConnected", label: "Connected Status" },
  { key: "statusWarning", label: "Slow Query Warning" },
  { key: "statusError", label: "SQL Error" },
];

const SYNTAX_FIELDS: Array<{ key: keyof EditorGridColors; label: string }> = [
  { key: "syntaxKeyword", label: "Keywords (SELECT, FROM)" },
  { key: "syntaxType", label: "Types (int4, uuid)" },
  { key: "syntaxString", label: "Strings ('active')" },
  { key: "syntaxNumber", label: "Numbers (42, 50)" },
  { key: "syntaxFunction", label: "Functions (count, now)" },
  { key: "syntaxOperator", label: "Operators (::, !=)" },
  { key: "syntaxComment", label: "Comments (-- note)" },
  { key: "syntaxIdentifier", label: "Identifiers (users.id)" },
];

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 rounded border border-subtle bg-app px-2.5 py-1.5 text-xs">
      <span className="truncate text-primary">{label}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#98d8aa"}
          onChange={(e) => onChange(e.target.value)}
          className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-18 rounded border border-subtle bg-surface px-1.5 py-0.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
        />
      </span>
    </label>
  );
}

export function ThemeModal({
  activeThemeId,
  customThemes,
  onSelectTheme,
  onSaveCustomTheme,
  onDeleteCustomTheme,
  onClose,
}: ThemeModalProps) {
  const allThemes = [...BUILTIN_THEMES, ...customThemes];
  const currentTheme =
    allThemes.find((t) => t.id === activeThemeId) ?? BUILTIN_THEMES[0];

  const [draft, setDraft] = useState<ThemeDefinition | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const startDuplicateOrNew = (source: ThemeDefinition, isNew = false) => {
    const id = `custom-${Date.now()}`;
    const copy: ThemeDefinition = {
      id,
      name: isNew ? "My Pebble Theme" : `${source.name} Copy`,
      mode: source.mode,
      isBuiltIn: false,
      appUi: { ...source.appUi },
      editorGrid: { ...source.editorGrid },
    };
    setDraft(copy);
    applyThemeToDocument(copy);
  };

  const startEditingCustom = (theme: ThemeDefinition) => {
    const copy: ThemeDefinition = {
      ...theme,
      isBuiltIn: false,
      appUi: { ...theme.appUi },
      editorGrid: { ...theme.editorGrid },
    };
    setDraft(copy);
    applyThemeToDocument(copy);
  };

  const updateAppUi = (key: keyof AppUiColors, value: string) => {
    if (!draft) {
      return;
    }
    const next: ThemeDefinition = {
      ...draft,
      appUi: { ...draft.appUi, [key]: value },
    };
    setDraft(next);
    applyThemeToDocument(next);
  };

  const updateEditorGrid = (key: keyof EditorGridColors, value: string) => {
    if (!draft) {
      return;
    }
    const next: ThemeDefinition = {
      ...draft,
      editorGrid: { ...draft.editorGrid, [key]: value },
    };
    setDraft(next);
    applyThemeToDocument(next);
  };

  const handleSaveDraft = async () => {
    if (!draft) {
      return;
    }
    setIsSaving(true);
    try {
      await onSaveCustomTheme({
        ...draft,
        name: draft.name.trim() || "Custom Theme",
      });
      setDraft(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelDraft = () => {
    setDraft(null);
    applyThemeToDocument(currentTheme);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-subtle bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-subtle bg-app px-5 py-3">
          <div className="flex items-center gap-2 font-semibold text-primary">
            <Palette className="h-4 w-4 text-accent-text" />
            <span>Themes &amp; Color Studio</span>
          </div>
          <div className="flex items-center gap-2">
            {!draft && (
              <button
                type="button"
                onClick={() => startDuplicateOrNew(currentTheme, true)}
                className="flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-on-accent transition hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Theme</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (draft) {
                  handleCancelDraft();
                }
                onClose();
              }}
              aria-label="Close theme studio"
              className="rounded p-1 text-muted transition hover:bg-elevated hover:text-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {draft ? (
            <div className="flex flex-col gap-5">
              {/* Theme Name & Polarity */}
              <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-subtle bg-app p-3">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[11px] text-muted">Theme Name</span>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) =>
                        setDraft({ ...draft, name: e.target.value })
                      }
                      className="w-56 rounded border border-subtle bg-surface px-2.5 py-1 text-primary outline-none focus:border-accent"
                    />
                  </label>
                  <div className="flex flex-col gap-1 text-xs">
                    <span className="text-[11px] text-muted">Base Mode</span>
                    <Select<"dark" | "light">
                      value={draft.mode}
                      ariaLabel="Base Mode"
                      options={[
                        { value: "dark", label: "Dark" },
                        { value: "light", label: "Light" },
                      ]}
                      onChange={(mode) => {
                        const next = {
                          ...draft,
                          mode,
                        };
                        setDraft(next);
                        applyThemeToDocument(next);
                      }}
                      className="w-28"
                      triggerClassName="bg-surface"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCancelDraft}
                    className="rounded-md border border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:text-primary"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveDraft()}
                    disabled={isSaving}
                    className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-50"
                  >
                    {isSaving ? "Saving..." : "Save & Apply"}
                  </button>
                </div>
              </div>

              {/* Live SQL Syntax Preview */}
              <div className="overflow-hidden rounded-lg border border-subtle bg-editor">
                <div className="border-b border-subtle bg-grid-header px-3 py-1.5 text-[11px] font-medium text-muted">
                  Live SQL Syntax Preview
                </div>
                <pre className="overflow-x-auto px-4 py-3 font-mono text-xs leading-6">
                  <code>
                    <span className="italic text-syntax-comment">
                      -- Preview syntax &amp; editor colors
                    </span>
                    {"\n"}
                    <span className="font-semibold text-syntax-keyword">
                      SELECT
                    </span>{" "}
                    <span className="text-syntax-function">count</span>
                    <span className="text-syntax-operator">(</span>
                    <span className="text-syntax-identifier">id</span>
                    <span className="text-syntax-operator">),</span>{" "}
                    <span className="text-syntax-identifier">created_at</span>
                    <span className="text-syntax-operator">::</span>
                    <span className="text-syntax-type">timestamptz</span>
                    {"\n"}
                    <span className="font-semibold text-syntax-keyword">
                      FROM
                    </span>{" "}
                    <span className="text-syntax-identifier">public.users</span>{" "}
                    <span className="font-semibold text-syntax-keyword">
                      WHERE
                    </span>{" "}
                    <span className="text-syntax-identifier">role</span>{" "}
                    <span className="text-syntax-operator">!=</span>{" "}
                    <span className="text-syntax-string">&apos;guest&apos;</span>{" "}
                    <span className="font-semibold text-syntax-keyword">
                      AND
                    </span>{" "}
                    <span className="text-syntax-identifier">id</span>{" "}
                    <span className="text-syntax-operator">&gt;</span>{" "}
                    <span className="text-syntax-number">42</span>
                    <span className="text-syntax-operator">;</span>
                  </code>
                </pre>
              </div>

              {/* Split Editor: Section 1 (App UI) & Section 2 (SQL Editor, Syntax & Data Grid) */}
              <div className="grid gap-5 md:grid-cols-2">
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-accent-text">
                    1. App UI
                  </h3>
                  <div className="flex flex-col gap-1.5">
                    {APP_UI_FIELDS.map((field) => (
                      <ColorField
                        key={field.key}
                        label={field.label}
                        value={draft.appUi[field.key]}
                        onChange={(val) => updateAppUi(field.key, val)}
                      />
                    ))}
                  </div>
                </section>

                <section className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-accent-text">
                      2. SQL Editor &amp; Data Grid
                    </h3>
                    <div className="flex flex-col gap-1.5">
                      {EDITOR_GRID_FIELDS.map((field) => (
                        <ColorField
                          key={field.key}
                          label={field.label}
                          value={draft.editorGrid[field.key]}
                          onChange={(val) => updateEditorGrid(field.key, val)}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Code Syntax Highlighting
                    </h4>
                    <div className="flex flex-col gap-1.5">
                      {SYNTAX_FIELDS.map((field) => (
                        <ColorField
                          key={field.key}
                          label={field.label}
                          value={draft.editorGrid[field.key]}
                          onChange={(val) => updateEditorGrid(field.key, val)}
                        />
                      ))}
                    </div>
                  </div>
                </section>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {/* Built-in Themes */}
              <section className="flex flex-col gap-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Built-in Themes
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {BUILTIN_THEMES.map((theme) => {
                    const isActive = theme.id === activeThemeId;
                    return (
                      <div
                        key={theme.id}
                        className={`flex flex-col justify-between gap-2.5 rounded-lg border p-3 transition ${
                          isActive
                            ? "border-accent bg-accent-soft"
                            : "border-subtle bg-app hover:border-accent/60"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectTheme(theme)}
                          className="flex flex-col gap-2 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-primary">
                              {theme.name}
                            </span>
                            {isActive && (
                              <Check className="h-3.5 w-3.5 text-accent-text" />
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-4 w-4 rounded-full border border-subtle"
                              style={{ backgroundColor: theme.appUi.bgApp }}
                            />
                            <span
                              className="h-4 w-4 rounded-full border border-subtle"
                              style={{
                                backgroundColor: theme.editorGrid.bgEditor,
                              }}
                            />
                            <span
                              className="h-4 w-4 rounded-full border border-subtle"
                              style={{
                                backgroundColor: theme.appUi.accentPrimary,
                              }}
                            />
                            <span
                              className="h-4 w-4 rounded-full border border-subtle"
                              style={{
                                backgroundColor: theme.editorGrid.syntaxKeyword,
                              }}
                            />
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => startDuplicateOrNew(theme, false)}
                          className="flex items-center justify-center gap-1 rounded border border-subtle bg-surface px-2 py-1 text-[11px] text-muted transition hover:text-primary"
                        >
                          <Copy className="h-3 w-3" />
                          <span>Customize Copy</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Custom Themes */}
              <section className="flex flex-col gap-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Custom Themes
                </h3>
                {customThemes.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-subtle bg-app px-4 py-6 text-center text-xs text-muted">
                    No custom themes yet. Click &ldquo;Create Theme&rdquo; or
                    &ldquo;Customize Copy&rdquo; on any theme above.
                  </div>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {customThemes.map((theme) => {
                      const isActive = theme.id === activeThemeId;
                      return (
                        <div
                          key={theme.id}
                          className={`flex flex-col justify-between gap-2.5 rounded-lg border p-3 transition ${
                            isActive
                              ? "border-accent bg-accent-soft"
                              : "border-subtle bg-app hover:border-accent/60"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectTheme(theme)}
                            className="flex flex-col gap-2 text-left"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-primary">
                                {theme.name}
                              </span>
                              {isActive && (
                                <Check className="h-3.5 w-3.5 text-accent-text" />
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-4 w-4 rounded-full border border-subtle"
                                style={{ backgroundColor: theme.appUi.bgApp }}
                              />
                              <span
                                className="h-4 w-4 rounded-full border border-subtle"
                                style={{
                                  backgroundColor: theme.editorGrid.bgEditor,
                                }}
                              />
                              <span
                                className="h-4 w-4 rounded-full border border-subtle"
                                style={{
                                  backgroundColor: theme.appUi.accentPrimary,
                                }}
                              />
                              <span
                                className="h-4 w-4 rounded-full border border-subtle"
                                style={{
                                  backgroundColor:
                                    theme.editorGrid.syntaxKeyword,
                                }}
                              />
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEditingCustom(theme)}
                              className="flex-1 rounded border border-subtle bg-surface px-2 py-1 text-[11px] text-muted transition hover:text-primary"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteCustomTheme(theme.id)}
                              aria-label={`Delete ${theme.name}`}
                              className="rounded border border-subtle bg-surface p-1 text-muted transition hover:text-error"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
