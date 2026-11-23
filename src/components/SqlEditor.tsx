import { useEffect, useRef } from "react";
import { basicSetup } from "codemirror";
import { PostgreSQL, sql as sqlLang } from "@codemirror/lang-sql";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { TableInfo } from "@/lib/tauri";

interface SqlEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onRun: () => void;
  tables: TableInfo[];
}

const pebbleEditorTheme = EditorView.theme({
  "&": {
    backgroundColor: "var(--bg-editor)",
    color: "var(--text-grid-cell)",
    fontFamily: "var(--font-mono)",
    fontSize: "12px",
    lineHeight: "1.6",
    minHeight: "140px",
    maxHeight: "320px",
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
    fontSize: "11px",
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
    borderRadius: "6px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--accent-soft)",
    color: "var(--accent-text)",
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

export function SqlEditor({ value, onChange, onRun, tables }: SqlEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const sqlCompartmentRef = useRef(new Compartment());

  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onRun);
  onChangeRef.current = onChange;
  onRunRef.current = onRun;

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
          sqlLang({
            dialect: PostgreSQL,
            schema: buildSchemaMap(tables),
          }),
        ),
        Prec.highest(
          keymap.of([
            {
              key: "Mod-Enter",
              run: () => {
                onRunRef.current();
                return true;
              },
            },
          ]),
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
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
        sqlLang({
          dialect: PostgreSQL,
          schema: buildSchemaMap(tables),
        }),
      ),
    });
  }, [tables]);

  return <div ref={containerRef} className="w-full select-text" />;
}
