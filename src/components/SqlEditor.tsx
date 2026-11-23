import { useEffect, useRef } from "react";
import { basicSetup } from "codemirror";
import { PostgreSQL, sql as sqlLang } from "@codemirror/lang-sql";
import { HighlightStyle, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { TableInfo } from "@/lib/tauri";

interface SqlEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onRun: () => void;
  tables: TableInfo[];
  activeTable?: TableInfo | null;
  fontSize?: number;
  onChangeFontSize?: (nextSize: number) => void;
}

const pebbleEditorTheme = EditorView.theme({
  "&": {
    backgroundColor: "var(--bg-editor)",
    color: "var(--text-grid-cell)",
    fontFamily: "var(--font-mono)",
    fontSize: "12px",
    lineHeight: "1.6",
    height: "100%",
  },
  ".cm-scroller": {
    overflow: "auto",
    fontFamily: "var(--font-mono)",
  },
  ".cm-content": {
    padding: "10px 0",
    caretColor: "var(--accent-primary)",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--accent-primary)",
    borderLeftWidth: "2px",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-gutters": {
    backgroundColor: "var(--bg-editor)",
    color: "var(--text-muted)",
    borderRight: "1px solid var(--border-subtle)",
    fontFamily: "var(--font-mono)",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "var(--bg-grid-row-hover)",
    color: "var(--accent-text)",
  },
  ".cm-activeLine": {
    backgroundColor: "color-mix(in srgb, var(--bg-grid-row-hover) 45%, transparent)",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection":
    {
      backgroundColor: "var(--accent-soft) !important",
    },
  ".cm-tooltip": {
    backgroundColor: "var(--bg-surface)",
    border: "1px solid var(--border-subtle)",
    color: "var(--text-primary)",
    borderRadius: "8px",
    boxShadow: "0 12px 32px rgba(0, 0, 0, 0.35)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete": {
    padding: "4px",
    fontFamily: "var(--font-mono)",
    fontSize: "12px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    fontFamily: "var(--font-mono)",
    maxHeight: "220px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "4px 8px",
    borderRadius: "5px",
    color: "var(--text-primary)",
    cursor: "pointer",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--accent-soft)",
    color: "var(--accent-text)",
  },
  ".cm-completionMatchedText": {
    textDecoration: "none",
    color: "var(--accent-text)",
    fontWeight: "600",
  },
  ".cm-completionIcon": {
    fontSize: "10px",
    width: "14px",
    textAlign: "center",
    opacity: "0.7",
    paddingRight: "0",
  },
  ".cm-completionIcon-keyword::after": {
    content: "'KW'",
    fontFamily: "var(--font-sans)",
    fontWeight: "600",
    fontSize: "9px",
    color: "var(--syntax-keyword)",
  },
  ".cm-completionIcon-keyword": {
    width: "20px",
  },
  ".cm-completionDetail": {
    marginLeft: "auto",
    fontSize: "11px",
    color: "var(--text-muted)",
    fontStyle: "normal",
  },
});

const pebbleHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--syntax-keyword)", fontWeight: "600" },
  { tag: [tags.typeName, tags.standard(tags.name)], color: "var(--syntax-type)" },
  { tag: [tags.string, tags.special(tags.string)], color: "var(--syntax-string)" },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--syntax-number)" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: "var(--syntax-function)" },
  { tag: [tags.operator, tags.punctuation, tags.separator], color: "var(--syntax-operator)" },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: "var(--syntax-comment)", fontStyle: "italic" },
  { tag: [tags.variableName, tags.propertyName, tags.name], color: "var(--syntax-identifier)" },
]);

function buildSchemaMap(tables: TableInfo[]): Record<string, string[]> {
  const schemaMap: Record<string, string[]> = {};
  for (const t of tables) {
    const qualified = `${t.schema}.${t.name}`;
    schemaMap[qualified] = t.columns;
    if (t.schema === "public") {
      schemaMap[t.name] = t.columns;
    }
  }
  return schemaMap;
}

function resolveDefaultTarget(
  tables: TableInfo[],
  activeTable: TableInfo | null | undefined,
  sqlText: string,
): { schema: string; table: string } | undefined {
  if (activeTable) {
    return { schema: activeTable.schema, table: activeTable.name };
  }
  const fromMatch = sqlText.match(
    /\bFROM\s+(?:(?:"([^"]+)"|([a-zA-Z_][\w$]*))\.)?(?:"([^"]+)"|([a-zA-Z_][\w$]*))/i,
  );
  if (!fromMatch) return undefined;
  const schema = fromMatch[1] ?? fromMatch[2];
  const table = fromMatch[3] ?? fromMatch[4];
  if (!table) return undefined;
  const matched = tables.find(
    (t) =>
      t.name === table && (!schema || t.schema === schema),
  );
  return matched ? { schema: matched.schema, table: matched.name } : undefined;
}

function buildSqlExtension(
  tables: TableInfo[],
  defaultTarget?: { schema: string; table: string },
) {
  return sqlLang({
    dialect: PostgreSQL,
    schema: buildSchemaMap(tables),
    defaultSchema: defaultTarget?.schema ?? "public",
    defaultTable: defaultTarget?.table,
    upperCaseKeywords: true,
  });
}

const MIN_FONT_SIZE = 10;
const MAX_FONT_SIZE = 28;
const DEFAULT_FONT_SIZE = 13;

function buildFontSizeExtension(fontSize: number) {
  return EditorView.theme({
    ".cm-scroller": {
      fontSize: `${fontSize}px`,
    },
    ".cm-gutters": {
      fontSize: `${Math.max(10, fontSize - 2)}px`,
    },
  });
}

export function SqlEditor({
  value,
  onChange,
  onRun,
  tables,
  activeTable,
  fontSize = DEFAULT_FONT_SIZE,
  onChangeFontSize,
}: SqlEditorProps) {
  const defaultTarget = resolveDefaultTarget(tables, activeTable, value);
  const defaultSchema = defaultTarget?.schema;
  const defaultTable = defaultTarget?.table;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const sqlCompartmentRef = useRef(new Compartment());
  const fontSizeCompartmentRef = useRef(new Compartment());

  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onRun);
  const fontSizeRef = useRef(fontSize);
  const onChangeFontSizeRef = useRef(onChangeFontSize);
  onChangeRef.current = onChange;
  onRunRef.current = onRun;
  fontSizeRef.current = fontSize;
  onChangeFontSizeRef.current = onChangeFontSize;

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    const startState = EditorState.create({
      doc: value,
      extensions: [
        basicSetup,
        pebbleEditorTheme,
        syntaxHighlighting(pebbleHighlightStyle),
        sqlCompartmentRef.current.of(
          buildSqlExtension(tables, defaultTarget),
        ),
        fontSizeCompartmentRef.current.of(buildFontSizeExtension(fontSize)),
        Prec.highest(
          keymap.of([
            {
              key: "Mod-Enter",
              run: () => {
                onRunRef.current();
                return true;
              },
            },
            {
              key: "Mod-=",
              run: () => {
                const next = Math.min(MAX_FONT_SIZE, fontSizeRef.current + 1);
                onChangeFontSizeRef.current?.(next);
                return true;
              },
            },
            {
              key: "Mod-+",
              run: () => {
                const next = Math.min(MAX_FONT_SIZE, fontSizeRef.current + 1);
                onChangeFontSizeRef.current?.(next);
                return true;
              },
            },
            {
              key: "Shift-Mod-=",
              run: () => {
                const next = Math.min(MAX_FONT_SIZE, fontSizeRef.current + 1);
                onChangeFontSizeRef.current?.(next);
                return true;
              },
            },
            {
              key: "Mod--",
              run: () => {
                const next = Math.max(MIN_FONT_SIZE, fontSizeRef.current - 1);
                onChangeFontSizeRef.current?.(next);
                return true;
              },
            },
            {
              key: "Mod-0",
              run: () => {
                onChangeFontSizeRef.current?.(DEFAULT_FONT_SIZE);
                return true;
              },
            },
            {
              key: "Mod-d",
              run: (view) => {
                const { from, to, empty } = view.state.selection.main;
                if (!empty) {
                  const selected = view.state.sliceDoc(from, to);
                  view.dispatch({
                    changes: { from: to, to, insert: selected },
                    selection: { anchor: to, head: to + selected.length },
                  });
                  return true;
                }
                const line = view.state.doc.lineAt(from);
                const colOffset = from - line.from;
                view.dispatch({
                  changes: {
                    from: line.to,
                    to: line.to,
                    insert: `\n${line.text}`,
                  },
                  selection: {
                    anchor: line.to + 1 + colOffset,
                  },
                });
                return true;
              },
            },
            {
              key: "Mod-x",
              run: (view) => {
                const { from, to, empty } = view.state.selection.main;
                if (!empty) {
                  const selected = view.state.sliceDoc(from, to);
                  void navigator.clipboard?.writeText(selected);
                  view.dispatch({
                    changes: { from, to, insert: "" },
                    selection: { anchor: from },
                  });
                  return true;
                }
                const line = view.state.doc.lineAt(from);
                const deleteFrom = line.from;
                const deleteTo =
                  line.to < view.state.doc.length ? line.to + 1 : line.to;
                const cutText = `${line.text}\n`;
                void navigator.clipboard?.writeText(cutText);
                view.dispatch({
                  changes: { from: deleteFrom, to: deleteTo, insert: "" },
                  selection: {
                    anchor: Math.min(deleteFrom, view.state.doc.length - (deleteTo - deleteFrom)),
                  },
                });
                return true;
              },
            },
          ]),
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());

            const isUserInput = update.transactions.some(
              (tr) => tr.isUserEvent("input.type") || tr.isUserEvent("input.paste"),
            );
            if (isUserInput) {
              const isPaste = update.transactions.some((tr) =>
                tr.isUserEvent("input.paste"),
              );
              const cursorPos = update.state.selection.main.head;
              const doc = update.state.doc;
              const changes: Array<{ from: number; to: number; insert: string }> = [];

              syntaxTree(update.state).iterate({
                enter(node) {
                  if (node.name !== "Keyword") return;
                  if (!isPaste && cursorPos >= node.from && cursorPos <= node.to) {
                    return;
                  }
                  const text = doc.sliceString(node.from, node.to);
                  const upper = text.toUpperCase();
                  if (text !== upper) {
                    changes.push({ from: node.from, to: node.to, insert: upper });
                  }
                },
              });

              if (changes.length > 0) {
                queueMicrotask(() => {
                  if (viewRef.current === update.view) {
                    update.view.dispatch({ changes });
                  }
                });
              }
            }
          }
        }),
      ],
    });

    const view = new EditorView({
      state: startState,
      parent: containerRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    const currentDoc = view.state.doc.toString();
    if (currentDoc !== value) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: sqlCompartmentRef.current.reconfigure(
        buildSqlExtension(
          tables,
          defaultSchema && defaultTable
            ? { schema: defaultSchema, table: defaultTable }
            : undefined,
        ),
      ),
    });
  }, [tables, defaultSchema, defaultTable]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: fontSizeCompartmentRef.current.reconfigure(
        buildFontSizeExtension(fontSize),
      ),
    });
  }, [fontSize]);

  return <div ref={containerRef} className="h-full w-full select-text" />;
}
