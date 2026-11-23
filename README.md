# Pebble

A fast, lightweight, cross-platform PostgreSQL GUI built with Tauri, React, TypeScript, and Rust.

![Pebble Preview](previews/preview.webp)

## Features

- **Connection Management**: Connect to PostgreSQL instances with configurable SSL modes (`disable`, `prefer`, `require`), saved connections, and recent connection history.
- **SSH Tunneling**: Built-in SSH tunnel support with automatic `~/.ssh` private key discovery and `ssh-agent` fallback.
- **Schema & Table Browser**: Browse schemas and tables with estimated row counts, column lists, and one-click table inspection.
- **SQL Editor**: Powered by CodeMirror 6 with PostgreSQL syntax highlighting, table/column autocomplete, multi-statement script execution, and `.sql` script file loading.
- **Data Grid & Inline Editing**: Paginated table browsing with resizable columns, inline cell editing, staged edits SQL preview & transactional commit, and a Cell Inspector drawer with JSON formatting.
- **Query Plan Visualizer**: Inspect `EXPLAIN` / `EXPLAIN ANALYZE` execution plans visually.
- **Server Activity Monitor**: View active database sessions and cancel running backend queries.
- **Query History**: Searchable execution history with slow-query highlighting and one-click load or re-run.
- **Data Export**: Export query results or table pages to CSV and JSON.
- **Custom Themes**: Built-in Dark and Light themes plus a live custom theme editor for UI and syntax colors.
- **Customizable Layout**: Resizable sidebar and editor panes, configurable page size, and slow-query threshold settings.

## Development

```bash
npm install
npm run tauri dev
```

## Build

```bash
npm run tauri build
```
