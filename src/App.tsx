import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Activity,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Columns3,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode,
  FilePlus,
  GitFork,
  HardDrive,
  History,
  KeyRound,
  Loader2,
  Lock,
  Minus,
  Moon,
  Palette,
  Play,
  Plug,
  PlugZap,
  RefreshCw,
  Regex,
  Rows3,
  Save,
  Search,
  Settings,
  Shield,
  Square,
  Sun,
  Table2,
  X,
} from "lucide-react";
import pebbleLogo from "@/assets/logo.svg";
import type { InspectedCell } from "@/components/CellInspectorDrawer";
import { QueryPlanView } from "@/components/QueryPlanView";
import { Select } from "@/components/Select";
import { SqlEditor } from "@/components/SqlEditor";
import type { StagedEdit } from "@/components/StagedEditsModal";

const CellInspectorDrawer = lazy(() =>
  import("@/components/CellInspectorDrawer").then((m) => ({
    default: m.CellInspectorDrawer,
  })),
);
const QueryHistoryDrawer = lazy(() =>
  import("@/components/QueryHistoryDrawer").then((m) => ({
    default: m.QueryHistoryDrawer,
  })),
);
const ServerActivityModal = lazy(() =>
  import("@/components/ServerActivityModal").then((m) => ({
    default: m.ServerActivityModal,
  })),
);
const SettingsModal = lazy(() =>
  import("@/components/SettingsModal").then((m) => ({
    default: m.SettingsModal,
  })),
);
const StagedEditsModal = lazy(() =>
  import("@/components/StagedEditsModal").then((m) => ({
    default: m.StagedEditsModal,
  })),
);
const ThemeModal = lazy(() =>
  import("@/components/ThemeModal").then((m) => ({
    default: m.ThemeModal,
  })),
);
import {
  buildExportFilename,
  downloadTextFile,
  serializeToCsv,
  serializeToJson,
} from "@/lib/export";
import {
  applyThemeToDocument,
  BUILTIN_THEMES,
  type ThemeDefinition,
} from "@/lib/themes";
import {
  clearQueryHistory,
  commitTableEdits,
  connectPostgres,
  DEFAULT_ACTIVE_THEME_ID,
  DEFAULT_DATABASE,
  DEFAULT_EDITOR_FONT_SIZE,
  DEFAULT_HOST,
  DEFAULT_PAGE_SIZE,
  DEFAULT_PORT,
  DEFAULT_SSH_PORT,
  DEFAULT_USER,
  deleteCustomTheme,
  deleteSavedConnection,
  disconnectPostgres,
  executeQuery,
  explainQuery,
  formatBytes,
  formatDuration,
  isTauriRuntime,
  listSshKeys,
  listTables,
  loadAppData,
  openSqlFile,
  queryTablePage,
  recordQueryHistory,
  recordRecentConnection,
  saveConnection,
  saveCustomTheme,
  saveSqlFile,
  SLOW_QUERY_THRESHOLD_MS,
  updateSettings,
  type AppSettings,
  type ColumnMeta,
  type ConnectionStatus,
  type ExplainResult,
  type QueryHistoryEntry,
  type QueryStats,
  type RecentConnection,
  type SavedConnection,
  type SslMode,
  type SshTunnelConfig,
  type StatementResult,
  type TableInfo,
} from "@/lib/tauri";

const INITIAL_SQL = "SELECT version();";
const DEFAULT_COL_WIDTH = 150;

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  activeThemeId: DEFAULT_ACTIVE_THEME_ID,
  defaultPageSize: DEFAULT_PAGE_SIZE,
  slowQueryThresholdMs: SLOW_QUERY_THRESHOLD_MS,
  autoRowSpacing: true,
  editorFontSize: DEFAULT_EDITOR_FONT_SIZE,
};

function formatCellValue(value: unknown): string {
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [savedConnections, setSavedConnections] = useState<SavedConnection[]>(
    [],
  );
  const [recentConnections, setRecentConnections] = useState<
    RecentConnection[]
  >([]);
  const [customThemes, setCustomThemes] = useState<ThemeDefinition[]>([]);
  const [queryHistory, setQueryHistory] = useState<QueryHistoryEntry[]>([]);
  const [sshKeys, setSshKeys] = useState<string[]>([]);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [inspectedCell, setInspectedCell] = useState<InspectedCell | null>(
    null,
  );

  const [showConnectForm, setShowConnectForm] = useState(true);
  const [connectionName, setConnectionName] = useState("");
  const [host, setHost] = useState(DEFAULT_HOST);
  const [port, setPort] = useState(String(DEFAULT_PORT));
  const [user, setUser] = useState(DEFAULT_USER);
  const [password, setPassword] = useState("");
  const [database, setDatabase] = useState(DEFAULT_DATABASE);
  const [sslMode, setSslMode] = useState<SslMode>("prefer");

  const [sshEnabled, setSshEnabled] = useState(false);
  const [sshHost, setSshHost] = useState("");
  const [sshPort, setSshPort] = useState(String(DEFAULT_SSH_PORT));
  const [sshUser, setSshUser] = useState("");
  const [sshKeyPath, setSshKeyPath] = useState("");

  const [connection, setConnection] = useState<ConnectionStatus | null>(null);
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [activeTable, setActiveTable] = useState<TableInfo | null>(null);
  const [primaryKeyColumns, setPrimaryKeyColumns] = useState<string[]>([]);
  const [stagedEdits, setStagedEdits] = useState<StagedEdit[]>([]);
  const [editingCell, setEditingCell] = useState<{
    rowIndex: number;
    columnIndex: number;
    draftValue: string;
  } | null>(null);
  const [showStagedModal, setShowStagedModal] = useState(false);
  const [isCommittingEdits, setIsCommittingEdits] = useState(false);
  const clickTimerRef = useRef<number | null>(null);

  const [sql, setSql] = useState(INITIAL_SQL);
  const [scriptFilePath, setScriptFilePath] = useState<string | null>(null);
  const [scriptFilename, setScriptFilename] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const openScriptInputRef = useRef<HTMLInputElement>(null);
  const isWindowsTauri =
    isTauriRuntime() && navigator.userAgent.includes("Windows");
  const [isWindowMaximized, setIsWindowMaximized] = useState(false);
  const [scriptResults, setScriptResults] = useState<StatementResult[]>([]);
  const [activeResultIndex, setActiveResultIndex] = useState(0);
  const [explainResult, setExplainResult] = useState<ExplainResult | null>(null);
  const [activeViewTab, setActiveViewTab] = useState<"results" | "plan">(
    "results",
  );
  const [columns, setColumns] = useState<ColumnMeta[]>([]);
  const [rows, setRows] = useState<unknown[][]>([]);
  const [stats, setStats] = useState<QueryStats | null>(null);

  const [page, setPage] = useState(1);
  const [estimatedTotalRows, setEstimatedTotalRows] = useState<number | null>(
    null,
  );
  const [isBusy, setIsBusy] = useState(false);
  const [isRefreshingTables, setIsRefreshingTables] = useState(false);
  const [isRunningQuery, setIsRunningQuery] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState(240);
  const [editorHeight, setEditorHeight] = useState(180);
  const [resizingAxis, setResizingAxis] = useState<"sidebar" | "editor" | null>(null);
  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  const [resizingColumn, setResizingColumn] = useState<string | null>(null);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [headerMenu, setHeaderMenu] = useState<{
    colName: string;
    x: number;
    y: number;
  } | null>(null);
  const [showColumnsMenu, setShowColumnsMenu] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const columnsMenuRef = useRef<HTMLDivElement>(null);
  const resultsContainerRef = useRef<HTMLElement>(null);
  const [resultsViewportHeight, setResultsViewportHeight] = useState(0);
  const [showTableFind, setShowTableFind] = useState(false);
  const [tableFindQuery, setTableFindQuery] = useState("");
  const [tableFindRegex, setTableFindRegex] = useState(false);
  const [tableFindError, setTableFindError] = useState<string | null>(null);
  const [activeFindMatch, setActiveFindMatch] = useState<{
    rowIndex: number;
    colIndex: number;
  } | null>(null);
  const tableFindInputRef = useRef<HTMLInputElement>(null);
  const activeFindCellRef = useRef<HTMLTableCellElement>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const allThemes = [...BUILTIN_THEMES, ...customThemes];
  const activeTheme =
    allThemes.find((t) => t.id === settings.activeThemeId) ?? BUILTIN_THEMES[0];
  const isDark = activeTheme.mode === "dark";

  useEffect(() => {
    if (!isTauriRuntime()) {
      applyThemeToDocument(BUILTIN_THEMES[0]);
      return;
    }

    void Promise.all([loadAppData(), listSshKeys()])
      .then(([data, discoveredKeys]) => {
        setSavedConnections(data.savedConnections);
        setRecentConnections(data.recentConnections);
        setCustomThemes(data.customThemes ?? []);
        setQueryHistory(data.queryHistory ?? []);
        setSettings(data.settings);
        if (typeof data.settings.sidebarWidth === "number") {
          setSidebarWidth(data.settings.sidebarWidth);
        }
        if (typeof data.settings.editorHeight === "number") {
          setEditorHeight(data.settings.editorHeight);
        }
        if (data.settings.columnWidths) {
          setColWidths(data.settings.columnWidths);
        }
        setSshKeys(discoveredKeys);

        const combined = [...BUILTIN_THEMES, ...(data.customThemes ?? [])];
        const matched =
          combined.find((t) => t.id === data.settings.activeThemeId) ??
          (data.settings.theme === "light"
            ? BUILTIN_THEMES[1]
            : BUILTIN_THEMES[0]);
        applyThemeToDocument(matched);
      })
      .catch((err) => {
        console.error("Failed to load Pebble app data:", err);
      });
  }, []);

  useEffect(() => {
    if (!editingCell) {
      return;
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setEditingCell(null);
      }
    };
    window.addEventListener("keydown", handleEscape, true);
    return () => window.removeEventListener("keydown", handleEscape, true);
  }, [editingCell]);

  const persistLayoutSettings = (partial: Partial<AppSettings>) => {
    const nextSettings: AppSettings = {
      ...settingsRef.current,
      ...partial,
    };
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    if (isTauriRuntime()) {
      void updateSettings(nextSettings).catch((err) => {
        console.error("Failed to persist layout settings:", err);
      });
    }
  };

  const handleNewScript = useCallback(() => {
    setSql("");
    setScriptFilePath(null);
    setScriptFilename(null);
    setActiveTable(null);
    setPrimaryKeyColumns([]);
    setStagedEdits([]);
    setEditingCell(null);
    setErrorMessage(null);
  }, []);

  const triggerOpenScriptFile = useCallback(async () => {
    if (isTauriRuntime()) {
      try {
        const opened = await openSqlFile();
        if (!opened) return;
        setSql(opened.content);
        setScriptFilePath(opened.path);
        setScriptFilename(opened.name);
        setActiveTable(null);
        setPrimaryKeyColumns([]);
        setStagedEdits([]);
        setEditingCell(null);
        setErrorMessage(null);
      } catch (err) {
        setErrorMessage(
          `Failed to open script file: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      return;
    }
    openScriptInputRef.current?.click();
  }, []);

  const handleSaveScript = useCallback(async () => {
    if (!isTauriRuntime()) {
      downloadTextFile(scriptFilename ?? "query_1.sql", sql, "text/sql");
      return;
    }
    try {
      const saved = await saveSqlFile(scriptFilePath, sql);
      if (!saved) return;
      setScriptFilePath(saved.path);
      setScriptFilename(saved.name);
      setErrorMessage(null);
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 1500);
    } catch (err) {
      setErrorMessage(
        `Failed to save script file: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }, [scriptFilePath, scriptFilename, sql]);

  const handleSaveScriptRef = useRef(handleSaveScript);
  handleSaveScriptRef.current = handleSaveScript;

  const handleScriptFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const content = new TextDecoder("utf-8").decode(buffer);
      setSql(content);
      setScriptFilePath(null);
      setActiveTable(null);
      setPrimaryKeyColumns([]);
      setStagedEdits([]);
      setEditingCell(null);
      setScriptFilename(file.name);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(`Failed to open script file: ${String(err)}`);
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey) {
        const key = event.key.toLowerCase();
        if (key === "n") {
          event.preventDefault();
          handleNewScript();
          return;
        }
        if (key === "o") {
          event.preventDefault();
          void triggerOpenScriptFile();
          return;
        }
        if (key === "s") {
          event.preventDefault();
          void handleSaveScriptRef.current();
          return;
        }
        if (key === "f") {
          const target = event.target as HTMLElement | null;
          if (target?.closest(".cm-editor")) {
            return;
          }
          if (columns.length > 0 && activeViewTab === "results") {
            event.preventDefault();
            setShowTableFind(true);
            window.requestAnimationFrame(() => {
              tableFindInputRef.current?.focus();
              tableFindInputRef.current?.select();
            });
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleNewScript, triggerOpenScriptFile, columns.length, activeViewTab]);

  useEffect(() => {
    if (activeFindMatch && activeFindCellRef.current) {
      activeFindCellRef.current.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    }
  }, [activeFindMatch]);

  useEffect(() => {
    setActiveFindMatch(null);
  }, [rows, columns]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlistenNew: (() => void) | undefined;
    let unlistenOpen: (() => void) | undefined;
    let unlistenSave: (() => void) | undefined;

    void listen("menu-new-script", () => {
      handleNewScript();
    }).then((unlisten) => {
      unlistenNew = unlisten;
    });
    void listen("menu-open-script", () => {
      void triggerOpenScriptFile();
    }).then((unlisten) => {
      unlistenOpen = unlisten;
    });
    void listen("menu-save-script", () => {
      void handleSaveScriptRef.current();
    }).then((unlisten) => {
      unlistenSave = unlisten;
    });

    return () => {
      unlistenNew?.();
      unlistenOpen?.();
      unlistenSave?.();
    };
  }, [handleNewScript, triggerOpenScriptFile]);

  useEffect(() => {
    if (!isWindowsTauri) return;
    const appWindow = getCurrentWindow();
    let unlistenResize: (() => void) | undefined;
    void appWindow.isMaximized().then(setIsWindowMaximized);
    void appWindow
      .onResized(async () => {
        setIsWindowMaximized(await appWindow.isMaximized());
      })
      .then((unlisten) => {
        unlistenResize = unlisten;
      });
    return () => {
      unlistenResize?.();
    };
  }, [isWindowsTauri]);

  useEffect(() => {
    const el = resultsContainerRef.current;
    if (!el) return;
    const updateHeight = () => setResultsViewportHeight(el.clientHeight);
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!headerMenu && !showColumnsMenu) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        headerMenu &&
        headerMenuRef.current &&
        !headerMenuRef.current.contains(target)
      ) {
        setHeaderMenu(null);
      }
      if (
        showColumnsMenu &&
        columnsMenuRef.current &&
        !columnsMenuRef.current.contains(target)
      ) {
        setShowColumnsMenu(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setHeaderMenu(null);
        setShowColumnsMenu(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [headerMenu, showColumnsMenu]);

  const startSidebarResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    let latestWidth = startWidth;
    setResizingAxis("sidebar");
    document.body.style.cursor = "col-resize";

    const handleMouseMove = (moveEvent: MouseEvent) => {
      latestWidth = Math.min(480, Math.max(160, startWidth + (moveEvent.clientX - startX)));
      setSidebarWidth(latestWidth);
    };

    const handleMouseUp = () => {
      setResizingAxis(null);
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      persistLayoutSettings({ sidebarWidth: Math.round(latestWidth) });
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const startEditorResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = editorHeight;
    let latestHeight = startHeight;
    setResizingAxis("editor");
    document.body.style.cursor = "row-resize";

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const maxEditorHeight = Math.max(240, window.innerHeight - 240);
      latestHeight = Math.min(maxEditorHeight, Math.max(90, startHeight + (moveEvent.clientY - startY)));
      setEditorHeight(latestHeight);
    };

    const handleMouseUp = () => {
      setResizingAxis(null);
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      persistLayoutSettings({ editorHeight: Math.round(latestHeight) });
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const startColumnResize = (colName: string, e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = colWidths[colName] ?? DEFAULT_COL_WIDTH;
    let latestWidth = startWidth;
    setResizingColumn(colName);
    document.body.style.cursor = "col-resize";

    const handleMouseMove = (moveEvent: MouseEvent) => {
      latestWidth = Math.min(900, Math.max(72, startWidth + (moveEvent.clientX - startX)));
      setColWidths((prev) => ({ ...prev, [colName]: latestWidth }));
    };

    const handleMouseUp = () => {
      setResizingColumn(null);
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      persistLayoutSettings({
        columnWidths: {
          ...(settingsRef.current.columnWidths ?? {}),
          [colName]: Math.round(latestWidth),
        },
      });
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const buildSshConfig = (): SshTunnelConfig | undefined => {
    if (!sshEnabled) {
      return undefined;
    }
    const parsedSshPort = Number.parseInt(sshPort, 10);
    return {
      enabled: true,
      host: sshHost || undefined,
      port: Number.isNaN(parsedSshPort) ? DEFAULT_SSH_PORT : parsedSshPort,
      user: sshUser || undefined,
      privateKeyPath: sshKeyPath || undefined,
    };
  };

  const applyConnectionPreset = (preset: {
    name?: string;
    host: string;
    port: number;
    user: string;
    database: string;
    sslMode: SslMode;
    sshTunnel?: SshTunnelConfig | null;
  }) => {
    setConnectionName(preset.name ?? "");
    setHost(preset.host);
    setPort(String(preset.port));
    setUser(preset.user);
    setDatabase(preset.database);
    setSslMode(preset.sslMode);

    if (preset.sshTunnel?.enabled) {
      setSshEnabled(true);
      setSshHost(preset.sshTunnel.host ?? "");
      setSshPort(String(preset.sshTunnel.port ?? DEFAULT_SSH_PORT));
      setSshUser(preset.sshTunnel.user ?? "");
      setSshKeyPath(preset.sshTunnel.privateKeyPath ?? "");
    } else {
      setSshEnabled(false);
      setSshHost("");
      setSshPort(String(DEFAULT_SSH_PORT));
      setSshUser("");
      setSshKeyPath("");
    }
  };

  const applyAndPersistTheme = async (theme: ThemeDefinition) => {
    applyThemeToDocument(theme);
    const nextSettings: AppSettings = {
      ...settings,
      theme: theme.mode,
      activeThemeId: theme.id,
    };
    setSettings(nextSettings);

    if (isTauriRuntime()) {
      try {
        await updateSettings(nextSettings);
      } catch (err) {
        console.error("Failed to persist theme setting:", err);
      }
    }
  };

  const toggleQuickMode = async () => {
    const target = isDark ? BUILTIN_THEMES[1] : BUILTIN_THEMES[0];
    await applyAndPersistTheme(target);
  };

  const handleSaveCustomTheme = async (theme: ThemeDefinition) => {
    if (!isTauriRuntime()) {
      setCustomThemes((prev) => {
        const exists = prev.some((t) => t.id === theme.id);
        return exists
          ? prev.map((t) => (t.id === theme.id ? theme : t))
          : [...prev, theme];
      });
      await applyAndPersistTheme(theme);
      return;
    }

    const updated = await saveCustomTheme(theme);
    setCustomThemes(updated.customThemes);
    await applyAndPersistTheme(theme);
  };

  const handleDeleteCustomTheme = async (id: string) => {
    if (!isTauriRuntime()) {
      setCustomThemes((prev) => prev.filter((t) => t.id !== id));
      if (settings.activeThemeId === id) {
        await applyAndPersistTheme(BUILTIN_THEMES[0]);
      }
      return;
    }

    const updated = await deleteCustomTheme(id);
    setCustomThemes(updated.customThemes);
    if (settings.activeThemeId === id) {
      await applyAndPersistTheme(BUILTIN_THEMES[0]);
    }
  };

  const refreshTables = async () => {
    setIsRefreshingTables(true);
    setErrorMessage(null);
    try {
      const [loadedTables] = await Promise.all([
        listTables(),
        new Promise((resolve) => window.setTimeout(resolve, 350)),
      ]);
      setTables(loadedTables);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsRefreshingTables(false);
    }
  };

  const handleSaveConnection = async () => {
    if (!isTauriRuntime()) {
      setErrorMessage(
        "Saving connections requires the Tauri desktop runtime (run `npm run tauri dev`).",
      );
      return;
    }

    const parsedPort = Number.parseInt(port, 10);
    const resolvedPort = Number.isNaN(parsedPort) ? DEFAULT_PORT : parsedPort;
    const resolvedHost = host.trim() || DEFAULT_HOST;
    const resolvedUser = user.trim() || DEFAULT_USER;
    const resolvedDatabase = database.trim() || DEFAULT_DATABASE;

    try {
      const updated = await saveConnection({
        name:
          connectionName.trim() ||
          `${resolvedHost}:${resolvedPort}/${resolvedDatabase}`,
        host: resolvedHost,
        port: resolvedPort,
        user: resolvedUser,
        database: resolvedDatabase,
        sslMode,
        sshTunnel: buildSshConfig(),
      });
      setSavedConnections(updated.savedConnections);
      setConnectionName("");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteSaved = async (id: string) => {
    try {
      const updated = await deleteSavedConnection(id);
      setSavedConnections(updated.savedConnections);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleConnect = async () => {
    if (!isTauriRuntime()) {
      setErrorMessage(
        "PostgreSQL connections require the Tauri desktop runtime (run `npm run tauri dev`).",
      );
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    try {
      const parsedPort = Number.parseInt(port, 10);
      const resolvedPort = Number.isNaN(parsedPort) ? DEFAULT_PORT : parsedPort;
      const resolvedHost = host.trim() || DEFAULT_HOST;
      const resolvedUser = user.trim() || DEFAULT_USER;
      const resolvedDatabase = database.trim() || DEFAULT_DATABASE;
      const sshTunnel = buildSshConfig();

      const status = await connectPostgres({
        host: resolvedHost,
        port: resolvedPort,
        user: resolvedUser,
        password: password || undefined,
        database: resolvedDatabase,
        sslMode,
        sshTunnel,
      });
      setConnection(status);
      setShowConnectForm(false);

      const updatedData = await recordRecentConnection({
        host: resolvedHost,
        port: resolvedPort,
        user: resolvedUser,
        database: resolvedDatabase,
        sslMode,
        sshTunnel,
      });
      setRecentConnections(updatedData.recentConnections);

      await refreshTables();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      await disconnectPostgres();
      setConnection(null);
      setTables([]);
      setActiveTable(null);
      setPrimaryKeyColumns([]);
      setStagedEdits([]);
      setEditingCell(null);
      setScriptResults([]);
      setActiveResultIndex(0);
      setColumns([]);
      setHiddenColumns([]);
      setHeaderMenu(null);
      setShowColumnsMenu(false);
      setRows([]);
      setStats(null);
      setEstimatedTotalRows(null);
      setShowConnectForm(true);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsBusy(false);
    }
  };

  const loadTablePage = async (table: TableInfo, targetPage: number) => {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const result = await queryTablePage(
        table.schema,
        table.name,
        targetPage,
        settings.defaultPageSize,
      );
      setActiveTable(table);
      setPrimaryKeyColumns(result.primaryKeyColumns);
      setStagedEdits([]);
      setEditingCell(null);
      setScriptResults([]);
      setActiveResultIndex(0);
      setActiveViewTab("results");
      setPage(result.page);
      setEstimatedTotalRows(result.estimatedTotalRows);
      setColumns(result.columns);
      setHiddenColumns([]);
      setHeaderMenu(null);
      setShowColumnsMenu(false);
      setRows(result.rows);
      setStats(result.stats);
      setSql(
        `SELECT *\nFROM "${table.schema}"."${table.name}"\nLIMIT ${settings.defaultPageSize} OFFSET ${(result.page - 1) * settings.defaultPageSize};`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsBusy(false);
    }
  };

  const stageCellEdit = (
    rowIndex: number,
    columnIndex: number,
    newValue: string | null,
  ) => {
    const col = columns[columnIndex];
    const row = rows[rowIndex];
    if (!col || !row || primaryKeyColumns.length === 0) {
      return;
    }

    const keys = primaryKeyColumns
      .map((pkName) => {
        const pkIdx = columns.findIndex((c) => c.name === pkName);
        if (pkIdx < 0) {
          return null;
        }
        const pkVal = row[pkIdx];
        if (pkVal === null || pkVal === undefined) {
          return null;
        }
        return { column: pkName, value: formatCellValue(pkVal) };
      })
      .filter((k): k is { column: string; value: string } => k !== null);

    if (keys.length !== primaryKeyColumns.length) {
      setErrorMessage("Cannot edit row: missing primary key value.");
      return;
    }

    const originalValue = row[columnIndex];
    const originalFormatted =
      originalValue === null || originalValue === undefined
        ? null
        : formatCellValue(originalValue);

    const editId = `${rowIndex}:${columnIndex}`;
    if (newValue === originalFormatted) {
      setStagedEdits((prev) => prev.filter((e) => e.id !== editId));
      return;
    }

    const nextEdit: StagedEdit = {
      id: editId,
      rowIndex,
      columnIndex,
      columnName: col.name,
      dataType: col.dataType,
      originalValue,
      newValue,
      keys,
    };

    setStagedEdits((prev) => {
      const filtered = prev.filter((e) => e.id !== editId);
      return [...filtered, nextEdit];
    });
  };

  const handleCommitStagedEdits = async () => {
    if (!activeTable || stagedEdits.length === 0) {
      return;
    }
    setIsCommittingEdits(true);
    setErrorMessage(null);
    try {
      await commitTableEdits(
        activeTable.schema,
        activeTable.name,
        stagedEdits.map((e) => ({
          keys: e.keys,
          columnName: e.columnName,
          newValue: e.newValue,
        })),
      );
      setStagedEdits([]);
      setShowStagedModal(false);
      await loadTablePage(activeTable, page);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsCommittingEdits(false);
    }
  };

  const selectScriptResult = (results: StatementResult[], index: number) => {
    const target = results[index];
    setActiveResultIndex(index);
    setColumns(target ? target.columns : []);
    setRows(target ? target.rows : []);
  };

  const handleRunQuery = async (sqlOverride?: string) => {
    const targetSql = sqlOverride ?? sql;
    if (!isTauriRuntime()) {
      setErrorMessage(
        "SQL execution requires the Tauri desktop runtime (run `npm run tauri dev`).",
      );
      return;
    }

    const activeLabel = connection?.label ?? `${host}:${port}/${database}`;
    setIsBusy(true);
    setIsRunningQuery(true);
    setErrorMessage(null);
    try {
      const [script] = await Promise.all([
        executeQuery(targetSql),
        new Promise((resolve) => window.setTimeout(resolve, 250)),
      ]);
      setActiveTable(null);
      setEstimatedTotalRows(null);
      setHiddenColumns([]);
      setHeaderMenu(null);
      setShowColumnsMenu(false);
      setScriptResults(script.results);
      setActiveViewTab("results");
      setStats(script.stats);
      if (script.results.length > 0) {
        const lastWithRows = script.results.findIndex(
          (r) => r.columns.length > 0,
        );
        selectScriptResult(
          script.results,
          lastWithRows >= 0 ? lastWithRows : 0,
        );
      } else {
        setActiveResultIndex(0);
        setColumns([]);
        setRows([]);
      }

      try {
        const updated = await recordQueryHistory({
          sql: targetSql,
          connectionLabel: activeLabel,
          rowCount: script.stats.rowCount,
          affectedRows: script.stats.affectedRows,
          byteSize: script.stats.byteSize,
          executionTimeMs: script.stats.executionTimeMs,
          status: "success",
        });
        setQueryHistory(updated.queryHistory);
      } catch (historyErr) {
        console.error("Failed to record query history:", historyErr);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);

      try {
        const updated = await recordQueryHistory({
          sql: targetSql,
          connectionLabel: activeLabel,
          rowCount: 0,
          affectedRows: null,
          byteSize: 0,
          executionTimeMs: 0,
          status: "error",
          errorMessage: msg,
        });
        setQueryHistory(updated.queryHistory);
      } catch (historyErr) {
        console.error("Failed to record failed query history:", historyErr);
      }
    } finally {
      setIsBusy(false);
      setIsRunningQuery(false);
    }
  };

  const handleClearHistory = async () => {
    if (!isTauriRuntime()) {
      setQueryHistory([]);
      return;
    }
    const updated = await clearQueryHistory();
    setQueryHistory(updated.queryHistory);
  };

  const handleSaveSettings = async (nextSettings: AppSettings) => {
    setSettings(nextSettings);
    if (isTauriRuntime()) {
      const updated = await updateSettings(nextSettings);
      setSettings(updated.settings);
    }
  };

  const handleExplainQuery = async () => {
    if (!isTauriRuntime()) {
      setErrorMessage(
        "EXPLAIN ANALYZE requires the Tauri desktop runtime (run `npm run tauri dev`).",
      );
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    try {
      const result = await explainQuery(sql);
      setExplainResult(result);
      setActiveViewTab("plan");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsBusy(false);
    }
  };

  const handleExport = (format: "csv" | "json") => {
    if (columns.length === 0) {
      return;
    }
    const filename = buildExportFilename(activeTable, page, format);
    if (format === "csv") {
      downloadTextFile(
        filename,
        serializeToCsv(columns, rows),
        "text/csv;charset=utf-8",
      );
    } else {
      downloadTextFile(
        filename,
        serializeToJson(columns, rows),
        "application/json;charset=utf-8",
      );
    }
  };

  const hiddenColumnSet = new Set(hiddenColumns);
  const visibleColumns = columns.filter((col) => !hiddenColumnSet.has(col.name));

  const updateColumnVisibility = (nextHidden: string[]) => {
    setHiddenColumns(nextHidden);
    if (columns.length === 0) return;

    const match = sql.match(
      /^(\s*SELECT\s+)([\s\S]+?)(\s+FROM\s+(?:"(?:[^"]|"")+"|[a-zA-Z_][\w$]*)(?:\.(?:"(?:[^"]|"")+"|[a-zA-Z_][\w$]*))?[\s\S]*)$/i,
    );
    if (!match) return;

    const rest = match[3];
    if (/\bJOIN\b/i.test(rest)) return;

    const selectClause = match[2].trim();
    const knownColNames = new Set(columns.map((c) => c.name));
    const knownQuotedCols = new Set(columns.map((c) => quoteIdent(c.name)));
    const isStar = selectClause === "*";
    const isAutoColumnList =
      !isStar &&
      selectClause
        .split(",")
        .map((part) => part.trim())
        .every(
          (part) => knownQuotedCols.has(part) || knownColNames.has(part),
        );

    if (!isStar && !isAutoColumnList) return;

    const nextHiddenSet = new Set(nextHidden);
    const nextVisible = columns.filter((c) => !nextHiddenSet.has(c.name));
    const nextSelectTarget =
      nextVisible.length === columns.length
        ? "*"
        : nextVisible.map((c) => quoteIdent(c.name)).join(", ");

    setSql(`${match[1]}${nextSelectTarget}${rest}`);
  };

  const toggleColumnVisibility = (colName: string) => {
    const isCurrentlyHidden = hiddenColumnSet.has(colName);
    if (!isCurrentlyHidden && visibleColumns.length <= 1) {
      return;
    }
    const nextHidden = isCurrentlyHidden
      ? hiddenColumns.filter((name) => name !== colName)
      : [...hiddenColumns, colName];
    updateColumnVisibility(nextHidden);
  };

  const hideAllExceptColumn = (colName: string) => {
    const nextHidden = columns
      .filter((col) => col.name !== colName)
      .map((col) => col.name);
    updateColumnVisibility(nextHidden);
    setHeaderMenu(null);
  };

  const totalPages =
    estimatedTotalRows !== null
      ? Math.max(1, Math.ceil(estimatedTotalRows / settings.defaultPageSize))
      : null;

  const isSlowQuery =
    stats !== null && stats.executionTimeMs >= settings.slowQueryThresholdMs;

  const useCompactRows =
    (settings.autoRowSpacing ?? true) &&
    rows.length > 0 &&
    resultsViewportHeight > 0 &&
    33 + rows.length * 33 > resultsViewportHeight;

  const findInTable = (
    direction: 1 | -1,
    queryOverride?: string,
    regexOverride?: boolean,
    fromCurrentScroll = false,
  ) => {
    const query = queryOverride ?? tableFindQuery;
    const isRegex = regexOverride ?? tableFindRegex;

    if (query.trim() === "" || rows.length === 0 || visibleColumns.length === 0) {
      setTableFindError(null);
      setActiveFindMatch(null);
      return;
    }

    let matcher: (text: string) => boolean;
    if (isRegex) {
      try {
        const re = new RegExp(query, "i");
        matcher = (text: string) => re.test(text);
        setTableFindError(null);
      } catch {
        setTableFindError("Invalid regex");
        setActiveFindMatch(null);
        return;
      }
    } else {
      const needle = query.toLowerCase();
      matcher = (text: string) => text.toLowerCase().includes(needle);
      setTableFindError(null);
    }

    const visibleColIndices: number[] = [];
    for (let i = 0; i < columns.length; i += 1) {
      if (!hiddenColumnSet.has(columns[i].name)) {
        visibleColIndices.push(i);
      }
    }
    if (visibleColIndices.length === 0) {
      setActiveFindMatch(null);
      return;
    }

    const numRows = rows.length;
    const numCols = visibleColIndices.length;
    const totalCells = numRows * numCols;

    let startFlatIndex = 0;
    if (activeFindMatch && !fromCurrentScroll) {
      const visColPos = visibleColIndices.indexOf(activeFindMatch.colIndex);
      const currentFlat =
        activeFindMatch.rowIndex * numCols + (visColPos >= 0 ? visColPos : 0);
      startFlatIndex =
        (currentFlat + direction + totalCells) % totalCells;
    } else {
      const rowHeight = useCompactRows ? 21 : 33;
      const scrollTop = resultsContainerRef.current?.scrollTop ?? 0;
      const approxRow = Math.min(
        numRows - 1,
        Math.max(0, Math.floor(scrollTop / rowHeight)),
      );
      startFlatIndex = approxRow * numCols;
    }

    for (let step = 0; step < totalCells; step += 1) {
      const flatIdx =
        (startFlatIndex + step * direction + totalCells) % totalCells;
      const rIdx = Math.floor(flatIdx / numCols);
      const cIdx = visibleColIndices[flatIdx % numCols];
      const cell = rows[rIdx]?.[cIdx];
      const text =
        cell === null || cell === undefined ? "NULL" : formatCellValue(cell);
      if (matcher(text)) {
        setActiveFindMatch({ rowIndex: rIdx, colIndex: cIdx });
        return;
      }
    }

    setActiveFindMatch(null);
  };

  return (
    <div className="flex h-screen w-screen flex-col bg-app text-primary select-none">
      {/* Top Toolbar */}
      <header
        data-tauri-drag-region={isWindowsTauri ? true : undefined}
        className="flex h-11 items-center justify-between border-b border-subtle bg-app px-4"
      >
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <img
              src={pebbleLogo}
              alt="Pebble logo"
              className="h-5 w-5 rounded-sm object-contain"
            />
            <span className="font-display text-base font-semibold tracking-tight">
              Pebble
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              if (connection?.connected) {
                void handleDisconnect();
              } else {
                setShowConnectForm((prev) => !prev);
              }
            }}
            disabled={connection?.connected ? isBusy : false}
            title={
              connection?.connected
                ? "Click to disconnect"
                : "Toggle connection form"
            }
            className={`group flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
              connection?.connected
                ? "bg-accent-soft text-accent-text hover:bg-error/15 hover:text-error"
                : "border border-subtle bg-surface text-muted hover:border-accent hover:text-primary"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full transition-colors ${
                connection?.connected
                  ? "bg-connected group-hover:bg-error"
                  : "bg-muted"
              }`}
            />
            <span>
              {connection?.connected
                ? connection.label
                : `${host}:${port} (disconnected)`}
            </span>
            {connection?.sslActive && (
              <Shield
                className="h-3 w-3 text-accent-text transition-colors group-hover:text-error"
                aria-label="SSL active"
              />
            )}
            {connection?.sshActive && (
              <Lock
                className="h-3 w-3 text-accent-text transition-colors group-hover:text-error"
                aria-label="SSH tunnel active"
              />
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {connection?.connected && (
            <>
              <button
                type="button"
                onClick={() => setShowActivityModal(true)}
                className="flex items-center gap-1.5 rounded-md border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-muted transition hover:bg-elevated hover:text-primary"
              >
                <Activity className="h-3.5 w-3.5 text-accent-text" />
                <span>Activity</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                disabled={isBusy}
                className="flex items-center gap-1.5 rounded-md border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-muted transition hover:bg-elevated hover:text-primary disabled:opacity-50"
              >
                <PlugZap className="h-3.5 w-3.5" />
                <span>Disconnect</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowHistoryDrawer(true)}
            className="flex items-center gap-1.5 rounded-md border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-muted transition hover:bg-elevated hover:text-primary"
          >
            <History className="h-3.5 w-3.5 text-accent-text" />
            <span>History</span>
            {queryHistory.length > 0 && (
              <span className="rounded-full bg-accent-soft px-1.5 text-[10px] font-semibold text-accent-text tabular-nums">
                {queryHistory.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowThemeModal(true)}
            className="flex items-center gap-1.5 rounded-md border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-muted transition hover:bg-elevated hover:text-primary"
          >
            <Palette className="h-3.5 w-3.5 text-accent-text" />
            <span>{activeTheme.name}</span>
          </button>
          <button
            type="button"
            onClick={() => void toggleQuickMode()}
            aria-label="Toggle dark or light mode"
            className="flex items-center gap-1.5 rounded-md border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-muted transition hover:bg-elevated hover:text-primary"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" />
                <span>Dark</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            aria-label="Open settings"
            className="flex items-center gap-1.5 rounded-md border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-muted transition hover:bg-elevated hover:text-primary"
          >
            <Settings className="h-3.5 w-3.5 text-accent-text" />
            <span>Settings</span>
          </button>
          {isWindowsTauri && (
            <div className="ml-2 flex items-center gap-1 border-l border-subtle pl-2">
              <button
                type="button"
                onClick={() => void getCurrentWindow().minimize()}
                aria-label="Minimize window"
                title="Minimize"
                className="flex h-7 w-7 items-center justify-center rounded text-muted transition hover:bg-elevated hover:text-primary"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void getCurrentWindow().toggleMaximize()}
                aria-label={
                  isWindowMaximized ? "Restore window" : "Maximize window"
                }
                title={isWindowMaximized ? "Restore" : "Maximize"}
                className="flex h-7 w-7 items-center justify-center rounded text-muted transition hover:bg-elevated hover:text-primary"
              >
                {isWindowMaximized ? (
                  <Copy className="h-3 w-3" />
                ) : (
                  <Square className="h-3 w-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void getCurrentWindow().close()}
                aria-label="Close window"
                title="Close"
                className="flex h-7 w-7 items-center justify-center rounded text-muted transition hover:bg-error hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Collapsible Connection Bar */}
      {showConnectForm && (
        <div className="flex flex-col gap-2 border-b border-subtle bg-surface px-4 py-2.5 text-xs">
          {(savedConnections.length > 0 || recentConnections.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 border-b border-subtle pb-2">
              {savedConnections.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 text-[11px] text-muted">
                    <Bookmark className="h-3 w-3" />
                    Saved:
                  </span>
                  {savedConnections.map((item) => (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-text"
                    >
                      <button
                        type="button"
                        onClick={() => applyConnectionPreset(item)}
                        className="flex items-center gap-1 hover:underline"
                      >
                        {item.sshTunnel?.privateKeyPath && (
                          <KeyRound className="h-2.5 w-2.5" />
                        )}
                        <span>{item.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSaved(item.id)}
                        aria-label={`Delete ${item.name}`}
                        className="rounded-full p-0.5 opacity-70 hover:opacity-100"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {recentConnections.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 text-[11px] text-muted">
                    <History className="h-3 w-3" />
                    Recent:
                  </span>
                  {recentConnections.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyConnectionPreset(item)}
                      className="inline-flex items-center gap-1 rounded-full border border-subtle bg-app px-2 py-0.5 text-[11px] text-muted transition hover:border-accent hover:text-primary"
                    >
                      {item.sshTunnel?.privateKeyPath && (
                        <KeyRound className="h-2.5 w-2.5" />
                      )}
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted">Profile Name</span>
              <input
                type="text"
                value={connectionName}
                onChange={(e) => setConnectionName(e.target.value)}
                placeholder="Local Postgres"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-32 rounded border border-subtle bg-app px-2 py-1 text-primary outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted">Host</span>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-32 rounded border border-subtle bg-app px-2 py-1 text-primary outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted">Port</span>
              <input
                type="text"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-18 rounded border border-subtle bg-app px-2 py-1 text-primary outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted">User</span>
              <input
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-24 rounded border border-subtle bg-app px-2 py-1 text-primary outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted">Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="(optional)"
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-28 rounded border border-subtle bg-app px-2 py-1 text-primary outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted">Database</span>
              <input
                type="text"
                value={database}
                onChange={(e) => setDatabase(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-26 rounded border border-subtle bg-app px-2 py-1 text-primary outline-none focus:border-accent"
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-muted">SSL Mode</span>
              <Select<SslMode>
                value={sslMode}
                ariaLabel="SSL Mode"
                options={[
                  { value: "disable", label: "disable" },
                  { value: "prefer", label: "prefer" },
                  { value: "require", label: "require" },
                ]}
                onChange={setSslMode}
                className="w-24"
              />
            </div>
            <button
              type="button"
              onClick={() => setSshEnabled((prev) => !prev)}
              className={`flex items-center gap-1.5 rounded border px-2.5 py-1.5 font-medium transition ${
                sshEnabled
                  ? "border-accent bg-accent-soft text-accent-text"
                  : "border-subtle bg-app text-muted hover:text-primary"
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>SSH</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveConnection()}
              disabled={isBusy}
              className="flex items-center gap-1.5 rounded border border-subtle bg-app px-2.5 py-1.5 font-medium text-muted transition hover:border-accent hover:text-primary disabled:opacity-50"
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={isBusy}
              className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-50"
            >
              <Plug className="h-3.5 w-3.5" />
              <span>{isBusy ? "Connecting..." : "Connect"}</span>
            </button>
          </div>

          {sshEnabled && (
            <div className="flex flex-wrap items-end gap-2 border-t border-subtle pt-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted">SSH Host</span>
                <input
                  type="text"
                  value={sshHost}
                  onChange={(e) => setSshHost(e.target.value)}
                  placeholder="bastion.example.com"
                  className="w-44 rounded border border-subtle bg-app px-2 py-1 text-primary outline-none focus:border-accent"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted">SSH Port</span>
                <input
                  type="text"
                  value={sshPort}
                  onChange={(e) => setSshPort(e.target.value)}
                  className="w-20 rounded border border-subtle bg-app px-2 py-1 text-primary outline-none focus:border-accent"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted">SSH User</span>
                <input
                  type="text"
                  value={sshUser}
                  onChange={(e) => setSshUser(e.target.value)}
                  placeholder="ubuntu"
                  className="w-28 rounded border border-subtle bg-app px-2 py-1 text-primary outline-none focus:border-accent"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="flex items-center gap-1 text-[11px] text-muted">
                  <KeyRound className="h-3 w-3" />
                  <span>SSH Key Path</span>
                </span>
                <input
                  type="text"
                  list="pebble-ssh-keys"
                  value={sshKeyPath}
                  onChange={(e) => setSshKeyPath(e.target.value)}
                  placeholder="~/.ssh/id_ed25519 (or ssh-agent)"
                  className="w-56 rounded border border-subtle bg-app px-2 py-1 font-mono text-[11px] text-primary outline-none focus:border-accent"
                />
                <datalist id="pebble-ssh-keys">
                  {sshKeys.map((key) => (
                    <option key={key} value={key} />
                  ))}
                </datalist>
              </label>
              {sshKeys.length > 0 && (
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] text-muted">
                    Detected ~/.ssh Keys
                  </span>
                  <Select
                    value={sshKeys.includes(sshKeyPath) ? sshKeyPath : ""}
                    ariaLabel="Detected SSH Keys"
                    options={[
                      { value: "", label: "Use ssh-agent / default" },
                      ...sshKeys.map((key) => ({ value: key, label: key })),
                    ]}
                    onChange={setSshKeyPath}
                    className="w-56"
                    triggerClassName="font-mono text-[11px]"
                    menuClassName="font-mono text-[11px]"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex min-h-0 flex-1">
        {/* Sidebar */}
        <aside
          style={{ width: sidebarWidth }}
          className="flex shrink-0 flex-col bg-app p-3"
        >
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Tables
            </span>
            {connection?.connected && (
              <button
                type="button"
                onClick={() => void refreshTables()}
                disabled={isBusy || isRefreshingTables}
                title="Refresh tables"
                className="rounded p-0.5 text-muted transition hover:bg-elevated hover:text-primary disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3 w-3 transition-transform ${
                    isRefreshingTables ? "animate-spin text-accent-text" : ""
                  }`}
                />
              </button>
            )}
          </div>

          <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
            {tables.length === 0 ? (
              <div className="px-2 py-3 text-xs text-muted">
                {connection?.connected
                  ? `No user tables found in "${connection.label.split("/").pop() ?? database}".`
                  : "Connect to browse tables."}
              </div>
            ) : (
              tables.map((table) => {
                const isActive =
                  activeTable?.schema === table.schema &&
                  activeTable?.name === table.name;
                return (
                  <button
                    key={`${table.schema}.${table.name}`}
                    type="button"
                    onClick={() => void loadTablePage(table, 1)}
                    className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition ${
                      isActive
                        ? "bg-accent-soft font-medium text-accent-text"
                        : "text-muted hover:bg-elevated hover:text-primary"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Table2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {table.schema === "public"
                          ? table.name
                          : `${table.schema}.${table.name}`}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] opacity-70">
                      ~{table.estimatedRows}
                    </span>
                  </button>
                );
              })
            )}
          </nav>
        </aside>

        {/* Sidebar Resize Handle */}
        <div
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize sidebar (double-click to reset)"
          onMouseDown={startSidebarResize}
          onDoubleClick={() => {
            setSidebarWidth(240);
            persistLayoutSettings({ sidebarWidth: 240 });
          }}
          className={`relative w-px shrink-0 cursor-col-resize transition-colors ${
            resizingAxis === "sidebar" ? "bg-accent" : "bg-[var(--border-subtle)] hover:bg-accent"
          }`}
        >
          <div className="absolute inset-y-0 -left-1 -right-1 z-10" />
        </div>

        {/* Editor + Results */}
        <main className="flex min-w-0 flex-1 flex-col">
          {/* SQL Editor */}
          <section className="flex shrink-0 flex-col bg-editor">
            <div className="flex items-center justify-between border-b border-subtle bg-surface px-4 py-2">
              <span className="text-xs font-medium text-accent-text">
                {activeTable
                  ? `${activeTable.schema}.${activeTable.name}`
                  : (scriptFilename ?? "query_1.sql")}
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={openScriptInputRef}
                  type="file"
                  accept=".sql,.txt,text/plain"
                  onChange={(e) => void handleScriptFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleNewScript}
                  title="New empty SQL script (Cmd/Ctrl+N)"
                  className="flex items-center gap-1 rounded-md border border-subtle bg-app px-2 py-1 text-xs font-medium text-muted transition hover:border-accent hover:text-primary"
                >
                  <FilePlus className="h-3 w-3 text-accent-text" />
                  <span>New</span>
                </button>
                <button
                  type="button"
                  onClick={() => void triggerOpenScriptFile()}
                  title="Open SQL script file (Cmd/Ctrl+O)"
                  className="flex items-center gap-1 rounded-md border border-subtle bg-app px-2 py-1 text-xs font-medium text-muted transition hover:border-accent hover:text-primary"
                >
                  <FileCode className="h-3 w-3 text-accent-text" />
                  <span>Open SQL</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveScript()}
                  title={
                    scriptFilePath
                      ? `Save to ${scriptFilePath} (Cmd/Ctrl+S)`
                      : "Save SQL script file (Cmd/Ctrl+S)"
                  }
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition ${
                    justSaved
                      ? "border-accent bg-accent-soft text-accent-text"
                      : "border-subtle bg-app text-muted hover:border-accent hover:text-primary"
                  }`}
                >
                  <Save className="h-3 w-3 text-accent-text" />
                  <span>{justSaved ? "Saved" : "Save SQL"}</span>
                </button>
                {columns.length > 0 && activeViewTab === "results" && (
                  <div ref={columnsMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setShowColumnsMenu((prev) => !prev)}
                      title="Show or hide columns"
                      className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition ${
                        hiddenColumns.length > 0
                          ? "border-accent bg-accent-soft text-accent-text"
                          : "border-subtle bg-app text-muted hover:border-accent hover:text-primary"
                      }`}
                    >
                      <Columns3 className="h-3 w-3 text-accent-text" />
                      <span>
                        Columns
                        {hiddenColumns.length > 0
                          ? ` (${visibleColumns.length}/${columns.length})`
                          : ""}
                      </span>
                    </button>
                    {showColumnsMenu && (
                      <div className="absolute right-0 z-50 mt-1 w-60 rounded-md border border-subtle bg-surface p-1.5 shadow-xl">
                        <div className="mb-1 flex items-center justify-between border-b border-subtle px-2 pb-1.5 text-[11px] font-medium text-muted">
                          <span>
                            {visibleColumns.length} of {columns.length} visible
                          </span>
                          {hiddenColumns.length > 0 && (
                            <button
                              type="button"
                              onClick={() => updateColumnVisibility([])}
                              className="text-accent-text hover:underline"
                            >
                              Show all
                            </button>
                          )}
                        </div>
                        <div className="max-h-60 overflow-y-auto">
                          {columns.map((col) => {
                            const isVisible = !hiddenColumnSet.has(col.name);
                            const isLastVisible =
                              isVisible && visibleColumns.length <= 1;
                            return (
                              <button
                                key={col.name}
                                type="button"
                                disabled={isLastVisible}
                                onClick={() => toggleColumnVisibility(col.name)}
                                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs text-primary transition hover:bg-elevated disabled:opacity-50"
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <span
                                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                      isVisible
                                        ? "border-accent bg-accent text-on-accent"
                                        : "border-subtle bg-app"
                                    }`}
                                  >
                                    {isVisible && (
                                      <Check className="h-2.5 w-2.5" />
                                    )}
                                  </span>
                                  <span className="truncate">{col.name}</span>
                                </span>
                                <span className="shrink-0 font-mono text-[10px] text-muted">
                                  {col.dataType}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => handleExport("csv")}
                  disabled={columns.length === 0 || activeViewTab === "plan"}
                  title="Export active grid to CSV"
                  className="flex items-center gap-1 rounded-md border border-subtle bg-app px-2 py-1 text-xs font-medium text-muted transition hover:border-accent hover:text-primary disabled:opacity-40"
                >
                  <Download className="h-3 w-3" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport("json")}
                  disabled={columns.length === 0 || activeViewTab === "plan"}
                  title="Export active grid to JSON"
                  className="flex items-center gap-1 rounded-md border border-subtle bg-app px-2 py-1 text-xs font-medium text-muted transition hover:border-accent hover:text-primary disabled:opacity-40"
                >
                  <Download className="h-3 w-3" />
                  <span>JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExplainQuery()}
                  disabled={isBusy}
                  className="flex items-center gap-1.5 rounded-md border border-subtle bg-app px-2.5 py-1 text-xs font-medium text-muted transition hover:border-accent hover:text-primary disabled:opacity-50"
                >
                  <GitFork className="h-3 w-3 text-accent-text" />
                  <span>Explain</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunQuery()}
                  disabled={isBusy}
                  className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1 text-xs font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-70"
                >
                  {isRunningQuery ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3 fill-current" />
                  )}
                  <span>{isRunningQuery ? "Running..." : "Run Query"}</span>
                </button>
              </div>
            </div>
            <div style={{ height: editorHeight }} className="min-h-0 overflow-hidden">
              <SqlEditor
                value={sql}
                onChange={setSql}
                onRun={() => void handleRunQuery()}
                tables={tables}
                activeTable={activeTable}
                fontSize={settings.editorFontSize ?? DEFAULT_EDITOR_FONT_SIZE}
                onChangeFontSize={(nextSize) =>
                  persistLayoutSettings({ editorFontSize: nextSize })
                }
              />
            </div>
          </section>

          {/* Editor / Results Resize Handle */}
          <div
            role="separator"
            aria-orientation="horizontal"
            title="Drag to resize editor (double-click to reset)"
            onMouseDown={startEditorResize}
            onDoubleClick={() => {
              setEditorHeight(180);
              persistLayoutSettings({ editorHeight: 180 });
            }}
            className={`relative h-px shrink-0 cursor-row-resize transition-colors ${
              resizingAxis === "editor" ? "bg-accent" : "bg-[var(--border-subtle)] hover:bg-accent"
            }`}
          >
            <div className="absolute inset-x-0 -top-1 -bottom-1 z-10" />
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="border-b border-subtle bg-elevated px-4 py-2 font-mono text-xs text-error select-text">
              {errorMessage}
            </div>
          )}

          {/* Results / Query Plan View Switcher */}
          {(explainResult !== null || scriptResults.length > 1) && (
            <div className="flex items-center justify-between gap-2 overflow-x-auto border-b border-subtle bg-surface px-4 py-1.5 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveViewTab("results")}
                  className={`rounded px-2.5 py-0.5 font-medium transition ${
                    activeViewTab === "results"
                      ? "bg-accent-soft text-accent-text"
                      : "text-muted hover:bg-elevated hover:text-primary"
                  }`}
                >
                  Results
                </button>
                <button
                  type="button"
                  onClick={() => setActiveViewTab("plan")}
                  className={`flex items-center gap-1 rounded px-2.5 py-0.5 font-medium transition ${
                    activeViewTab === "plan"
                      ? "bg-accent-soft text-accent-text"
                      : "text-muted hover:bg-elevated hover:text-primary"
                  }`}
                >
                  <GitFork className="h-3 w-3" />
                  <span>Query Plan</span>
                </button>
              </div>

              {activeViewTab === "results" && scriptResults.length > 1 && (
                <div className="flex items-center gap-1.5">
                  {scriptResults.map((res, idx) => {
                    const isSelected = idx === activeResultIndex;
                    const summary =
                      res.columns.length > 0
                        ? `${res.stats.rowCount} rows`
                        : `${res.stats.affectedRows ?? 0} affected`;
                    return (
                      <button
                        key={res.statementIndex}
                        type="button"
                        onClick={() => selectScriptResult(scriptResults, idx)}
                        className={`rounded px-2.5 py-0.5 font-medium transition ${
                          isSelected
                            ? "bg-accent-soft text-accent-text"
                            : "text-muted hover:bg-elevated hover:text-primary"
                        }`}
                      >
                        Result {res.statementIndex} ({summary})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Data Grid or Query Plan Tree */}
          <section
            ref={resultsContainerRef}
            className="relative min-h-0 flex-1 overflow-auto bg-editor select-text"
          >
            {showTableFind && activeViewTab === "results" && columns.length > 0 && (
              <div className="pointer-events-none sticky top-0 z-30 flex h-0 justify-end overflow-visible pr-3 pt-2">
                <div className="pointer-events-auto flex h-8 items-center gap-1.5 rounded-lg border border-subtle bg-surface px-2.5 py-1 text-xs shadow-xl">
                <Search className="h-3.5 w-3.5 shrink-0 text-muted" />
                <input
                  ref={tableFindInputRef}
                  type="text"
                  value={tableFindQuery}
                  onChange={(e) => {
                    const nextQuery = e.target.value;
                    setTableFindQuery(nextQuery);
                    findInTable(1, nextQuery, tableFindRegex, true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      findInTable(e.shiftKey ? -1 : 1);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setShowTableFind(false);
                      setActiveFindMatch(null);
                      setTableFindError(null);
                    }
                  }}
                  placeholder="Find in table..."
                  aria-label="Find in table"
                  className="w-44 bg-transparent text-xs text-primary outline-none placeholder:text-muted"
                />
                {tableFindError && (
                  <span className="text-[11px] text-error">
                    {tableFindError}
                  </span>
                )}
                {!tableFindError &&
                  tableFindQuery.trim() !== "" &&
                  activeFindMatch === null && (
                    <span className="text-[11px] text-muted">No match</span>
                  )}
                {activeFindMatch && (
                  <span className="text-[11px] text-accent-text tabular-nums">
                    R{activeFindMatch.rowIndex + 1}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const nextRegex = !tableFindRegex;
                    setTableFindRegex(nextRegex);
                    findInTable(1, tableFindQuery, nextRegex, true);
                  }}
                  title="Toggle regular expression (.*)"
                  aria-pressed={tableFindRegex}
                  className={`rounded border px-1.5 py-0.5 transition ${
                    tableFindRegex
                      ? "border-accent bg-accent-soft text-accent-text"
                      : "border-subtle bg-app text-muted hover:text-primary"
                  }`}
                >
                  <Regex className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => findInTable(-1)}
                  disabled={tableFindQuery.trim() === ""}
                  title="Previous match (Shift+Enter)"
                  aria-label="Previous match"
                  className="rounded p-0.5 text-muted transition hover:bg-elevated hover:text-primary disabled:opacity-40"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => findInTable(1)}
                  disabled={tableFindQuery.trim() === ""}
                  title="Next match (Enter)"
                  aria-label="Next match"
                  className="rounded p-0.5 text-muted transition hover:bg-elevated hover:text-primary disabled:opacity-40"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowTableFind(false);
                    setActiveFindMatch(null);
                    setTableFindError(null);
                  }}
                  title="Close find bar (Esc)"
                  aria-label="Close find bar"
                  className="rounded p-0.5 text-muted transition hover:bg-elevated hover:text-primary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                </div>
              </div>
            )}
            {activeViewTab === "plan" ? (
              <QueryPlanView explainResult={explainResult} />
            ) : columns.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-muted">
                {stats?.affectedRows !== null && stats?.affectedRows !== undefined
                  ? `Command completed (${stats.affectedRows} rows affected).`
                  : "Run a query or select a table from the sidebar."}
              </div>
            ) : (
              <table
                style={{
                  width: visibleColumns.reduce(
                    (sum, col) => sum + (colWidths[col.name] ?? DEFAULT_COL_WIDTH),
                    0,
                  ),
                }}
                className="min-w-full table-fixed border-collapse text-left text-xs"
              >
                <colgroup>
                  {visibleColumns.map((col) => (
                    <col
                      key={col.name}
                      style={{ width: colWidths[col.name] ?? DEFAULT_COL_WIDTH }}
                    />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-10 bg-grid-header text-muted">
                  <tr className="border-b border-subtle">
                    {visibleColumns.map((col, colIdx) => (
                      <th
                        key={col.name}
                        onClick={(e) => {
                          if (e.button !== 0) return;
                          setHeaderMenu({
                            colName: col.name,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setHeaderMenu({
                            colName: col.name,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        title="Click or right-click for column options"
                        className="relative cursor-pointer select-none truncate border-r border-subtle px-2.5 py-2 pr-3 font-medium transition-colors hover:bg-elevated/60 last:border-r-0"
                      >
                        <span className="truncate">
                          {col.name}{" "}
                          <span className="ml-1 font-mono text-[10px] opacity-75">
                            {col.dataType}
                          </span>
                        </span>
                        {colIdx < visibleColumns.length - 1 && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-0 right-0 bottom-0 w-px bg-muted/25"
                          />
                        )}
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          title="Drag to resize column (double-click to reset)"
                          onClick={(e) => e.stopPropagation()}
                          onContextMenu={(e) => e.stopPropagation()}
                          onMouseDown={(e) => startColumnResize(col.name, e)}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            const nextWidths = { ...colWidths };
                            delete nextWidths[col.name];
                            setColWidths(nextWidths);
                            persistLayoutSettings({ columnWidths: nextWidths });
                          }}
                          className={`absolute top-0 right-0 bottom-0 w-1 cursor-col-resize transition-colors ${
                            resizingColumn === col.name
                              ? "bg-accent"
                              : "hover:bg-accent/70"
                          }`}
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle font-mono">
                  {rows.map((row, rowIdx) => (
                    <tr
                      key={rowIdx}
                      className={`transition hover:bg-grid-row-hover ${
                        rowIdx % 2 === 1 ? "bg-grid-row-alt" : ""
                      }`}
                    >
                      {row.map((cell, cellIdx) => {
                        const colMeta = columns[cellIdx];
                        if (!colMeta || hiddenColumnSet.has(colMeta.name)) {
                          return null;
                        }
                        const isEditing =
                          editingCell?.rowIndex === rowIdx &&
                          editingCell?.columnIndex === cellIdx;
                        const staged = stagedEdits.find(
                          (e) =>
                            e.rowIndex === rowIdx && e.columnIndex === cellIdx,
                        );
                        const displayValue = staged ? staged.newValue : cell;
                        const canEdit =
                          activeTable !== null && primaryKeyColumns.length > 0;

                        const isFindMatch =
                          activeFindMatch?.rowIndex === rowIdx &&
                          activeFindMatch?.colIndex === cellIdx;

                        return (
                          <td
                            key={cellIdx}
                            ref={isFindMatch ? activeFindCellRef : undefined}
                            onClick={() => {
                              if (isEditing) {
                                return;
                              }
                              if (clickTimerRef.current !== null) {
                                window.clearTimeout(clickTimerRef.current);
                              }
                              clickTimerRef.current = window.setTimeout(() => {
                                clickTimerRef.current = null;
                                setInspectedCell({
                                  columnName: columns[cellIdx].name,
                                  dataType: columns[cellIdx].dataType,
                                  rowIndex: rowIdx,
                                  value: displayValue,
                                });
                              }, 180);
                            }}
                            onDoubleClick={() => {
                              if (clickTimerRef.current !== null) {
                                window.clearTimeout(clickTimerRef.current);
                                clickTimerRef.current = null;
                              }
                              if (!canEdit) {
                                return;
                              }
                              setEditingCell({
                                rowIndex: rowIdx,
                                columnIndex: cellIdx,
                                draftValue:
                                  displayValue === null ||
                                  displayValue === undefined
                                    ? ""
                                    : formatCellValue(displayValue),
                              });
                            }}
                            title={
                              canEdit
                                ? "Click to inspect · Double-click to edit"
                                : "Click to inspect"
                            }
                            className={`cursor-pointer truncate border-r border-subtle px-2.5 text-grid-cell last:border-r-0 ${
                              useCompactRows ? "py-0.5 leading-tight" : "py-2"
                            } ${
                              isFindMatch
                                ? "bg-accent-soft ring-2 ring-inset ring-accent"
                                : staged
                                  ? "bg-accent-soft ring-1 ring-inset ring-accent"
                                  : ""
                            }`}
                          >
                            {isEditing ? (
                              <div
                                className="flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingCell.draftValue}
                                  autoComplete="off"
                                  autoCorrect="off"
                                  autoCapitalize="off"
                                  spellCheck={false}
                                  onChange={(e) =>
                                    setEditingCell({
                                      ...editingCell,
                                      draftValue: e.target.value,
                                    })
                                  }
                                  onBlur={() => setEditingCell(null)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      stageCellEdit(
                                        rowIdx,
                                        cellIdx,
                                        editingCell.draftValue,
                                      );
                                      setEditingCell(null);
                                    } else if (e.key === "Escape") {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setEditingCell(null);
                                    }
                                  }}
                                  className="w-full min-w-24 rounded border border-accent bg-app px-1.5 py-0.5 font-mono text-xs text-primary outline-none"
                                />
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    stageCellEdit(rowIdx, cellIdx, null);
                                    setEditingCell(null);
                                  }}
                                  className="rounded border border-subtle bg-surface px-1.5 py-0.5 text-[10px] text-muted hover:text-primary"
                                >
                                  NULL
                                </button>
                              </div>
                            ) : displayValue === null ||
                              displayValue === undefined ? (
                              <span className="rounded bg-elevated px-1.5 py-0.5 italic text-null-badge">
                                NULL
                              </span>
                            ) : (
                              formatCellValue(displayValue)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* Staged Edits Bar */}
          {stagedEdits.length > 0 && activeTable && (
            <div className="flex items-center justify-between border-t border-subtle bg-accent-soft px-4 py-1.5 text-xs">
              <span className="font-medium text-accent-text tabular-nums">
                {stagedEdits.length} staged{" "}
                {stagedEdits.length === 1 ? "edit" : "edits"} on{" "}
                {activeTable.schema}.{activeTable.name}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStagedEdits([])}
                  className="rounded border border-subtle bg-surface px-2.5 py-0.5 text-[11px] font-medium text-muted transition hover:text-error"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => setShowStagedModal(true)}
                  className="rounded bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-on-accent transition hover:opacity-90"
                >
                  Preview SQL &amp; Commit
                </button>
              </div>
            </div>
          )}

          {/* Query Performance & Pagination Status Bar */}
          <footer className="flex h-8 items-center justify-between border-t border-subtle bg-app px-4 text-xs text-muted tabular-nums">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5 text-primary">
                <Rows3 className="h-3.5 w-3.5 text-accent-text" />
                <span>
                  {stats
                    ? stats.affectedRows !== null && stats.rowCount === 0
                      ? `${stats.affectedRows} affected`
                      : `${stats.rowCount} rows`
                    : "0 rows"}
                </span>
              </span>
              <span className="flex items-center gap-1.5">
                <HardDrive className="h-3.5 w-3.5" />
                <span>{stats ? formatBytes(stats.byteSize) : "0 B"}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Clock
                  className={`h-3.5 w-3.5 ${
                    isSlowQuery ? "text-warning" : "text-connected"
                  }`}
                />
                <span className={isSlowQuery ? "text-warning" : undefined}>
                  {stats ? formatDuration(stats.executionTimeMs) : "0.0 ms"}
                </span>
              </span>
            </div>

            {activeTable ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadTablePage(activeTable, page - 1)}
                  disabled={isBusy || page <= 1}
                  aria-label="Previous page"
                  className="rounded p-0.5 transition hover:bg-elevated hover:text-primary disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span>
                  Page {page}
                  {totalPages !== null ? ` of ${totalPages}` : ""} ·{" "}
                  {settings.defaultPageSize} rows/page
                </span>
                <button
                  type="button"
                  onClick={() => void loadTablePage(activeTable, page + 1)}
                  disabled={isBusy || rows.length < settings.defaultPageSize}
                  aria-label="Next page"
                  className="rounded p-0.5 transition hover:bg-elevated hover:text-primary disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div>Ready</div>
            )}
          </footer>
        </main>
      </div>

      {headerMenu && (
        <div
          ref={headerMenuRef}
          style={{
            left: Math.min(headerMenu.x, window.innerWidth - 210),
            top: Math.min(headerMenu.y, window.innerHeight - 140),
          }}
          className="fixed z-50 w-52 rounded-md border border-subtle bg-surface p-1 text-xs shadow-xl"
        >
          <button
            type="button"
            disabled={visibleColumns.length <= 1}
            onClick={() => {
              toggleColumnVisibility(headerMenu.colName);
              setHeaderMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-primary transition hover:bg-elevated disabled:opacity-40"
          >
            <EyeOff className="h-3.5 w-3.5 shrink-0 text-muted" />
            <span className="truncate">Hide &ldquo;{headerMenu.colName}&rdquo;</span>
          </button>
          <button
            type="button"
            disabled={columns.length <= 1}
            onClick={() => hideAllExceptColumn(headerMenu.colName)}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-primary transition hover:bg-elevated disabled:opacity-40"
          >
            <Eye className="h-3.5 w-3.5 shrink-0 text-muted" />
            <span className="truncate">
              Only &ldquo;{headerMenu.colName}&rdquo;
            </span>
          </button>
          {hiddenColumns.length > 0 && (
            <>
              <div className="my-1 border-t border-subtle" />
              <button
                type="button"
                onClick={() => {
                  updateColumnVisibility([]);
                  setHeaderMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left font-medium text-accent-text transition hover:bg-elevated"
              >
                <Columns3 className="h-3.5 w-3.5 shrink-0" />
                <span>Show all columns ({columns.length})</span>
              </button>
            </>
          )}
        </div>
      )}

      <Suspense fallback={null}>
        {showThemeModal && (
          <ThemeModal
            activeThemeId={settings.activeThemeId}
            customThemes={customThemes}
            onSelectTheme={(theme) => void applyAndPersistTheme(theme)}
            onSaveCustomTheme={handleSaveCustomTheme}
            onDeleteCustomTheme={handleDeleteCustomTheme}
            onClose={() => setShowThemeModal(false)}
          />
        )}

        {showHistoryDrawer && (
          <QueryHistoryDrawer
            entries={queryHistory}
            slowQueryThresholdMs={settings.slowQueryThresholdMs}
            onLoadSql={(nextSql) => setSql(nextSql)}
            onRunSql={(nextSql) => {
              setSql(nextSql);
              setShowHistoryDrawer(false);
              void handleRunQuery(nextSql);
            }}
            onClearHistory={handleClearHistory}
            onClose={() => setShowHistoryDrawer(false)}
          />
        )}

        {showSettingsModal && (
          <SettingsModal
            settings={settings}
            onSave={handleSaveSettings}
            onClose={() => setShowSettingsModal(false)}
          />
        )}

        {showActivityModal && (
          <ServerActivityModal
            slowQueryThresholdMs={settings.slowQueryThresholdMs}
            onClose={() => setShowActivityModal(false)}
          />
        )}

        {inspectedCell && (
          <CellInspectorDrawer
            cell={inspectedCell}
            onClose={() => setInspectedCell(null)}
          />
        )}

        {showStagedModal && activeTable && (
          <StagedEditsModal
            schema={activeTable.schema}
            table={activeTable.name}
            edits={stagedEdits}
            isCommitting={isCommittingEdits}
            onRemoveEdit={(id) =>
              setStagedEdits((prev) => prev.filter((e) => e.id !== id))
            }
            onDiscardAll={() => {
              setStagedEdits([]);
              setShowStagedModal(false);
            }}
            onCommit={handleCommitStagedEdits}
            onClose={() => setShowStagedModal(false)}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
