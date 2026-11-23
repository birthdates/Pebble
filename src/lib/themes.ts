export interface AppUiColors {
  bgApp: string;
  bgSurface: string;
  bgElevated: string;
  borderSubtle: string;
  accentPrimary: string;
  accentOnPrimary: string;
  accentSoft: string;
  accentText: string;
  textPrimary: string;
  textMuted: string;
}

export interface EditorGridColors {
  bgEditor: string;
  bgGridHeader: string;
  bgGridRowAlt: string;
  bgGridRowHover: string;
  textGridCell: string;
  textNullBadge: string;
  syntaxKeyword: string;
  syntaxType: string;
  syntaxString: string;
  statusConnected: string;
  statusWarning: string;
  statusError: string;
}

export interface ThemeDefinition {
  id: string;
  name: string;
  mode: "dark" | "light";
  isBuiltIn?: boolean;
  appUi: AppUiColors;
  editorGrid: EditorGridColors;
}

export const BUILTIN_THEMES: ThemeDefinition[] = [
  {
    id: "pebble-dark",
    name: "Pebble Dark",
    mode: "dark",
    isBuiltIn: true,
    appUi: {
      bgApp: "#161918",
      bgSurface: "#1e2220",
      bgElevated: "#272c29",
      borderSubtle: "#2f3632",
      accentPrimary: "#98d8aa",
      accentOnPrimary: "#161918",
      accentSoft: "#26382e",
      accentText: "#98d8aa",
      textPrimary: "#e6ebe8",
      textMuted: "#8f9994",
    },
    editorGrid: {
      bgEditor: "#1e2220",
      bgGridHeader: "#272c29",
      bgGridRowAlt: "#222724",
      bgGridRowHover: "#26382e",
      textGridCell: "#e6ebe8",
      textNullBadge: "#8f9994",
      syntaxKeyword: "#98d8aa",
      syntaxType: "#c6a0f6",
      syntaxString: "#e5c07b",
      statusConnected: "#98d8aa",
      statusWarning: "#e5c07b",
      statusError: "#e06c75",
    },
  },
  {
    id: "pebble-light",
    name: "Pebble Light",
    mode: "light",
    isBuiltIn: true,
    appUi: {
      bgApp: "#f4f6f4",
      bgSurface: "#ffffff",
      bgElevated: "#eaefea",
      borderSubtle: "#dde4de",
      accentPrimary: "#7bc496",
      accentOnPrimary: "#1c211e",
      accentSoft: "#e3f2e8",
      accentText: "#2e6f49",
      textPrimary: "#1c211e",
      textMuted: "#68736d",
    },
    editorGrid: {
      bgEditor: "#ffffff",
      bgGridHeader: "#eaefea",
      bgGridRowAlt: "#f7f9f7",
      bgGridRowHover: "#e3f2e8",
      textGridCell: "#1c211e",
      textNullBadge: "#68736d",
      syntaxKeyword: "#2e6f49",
      syntaxType: "#7c4dff",
      syntaxString: "#b88a2e",
      statusConnected: "#2e6f49",
      statusWarning: "#b88a2e",
      statusError: "#c94f59",
    },
  },
  {
    id: "one-dark-pro",
    name: "One Dark Pro",
    mode: "dark",
    isBuiltIn: true,
    appUi: {
      bgApp: "#21252b",
      bgSurface: "#282c34",
      bgElevated: "#2c313c",
      borderSubtle: "#3a3f4b",
      accentPrimary: "#61afef",
      accentOnPrimary: "#1e2227",
      accentSoft: "#2c3b4d",
      accentText: "#61afef",
      textPrimary: "#abb2bf",
      textMuted: "#7f848e",
    },
    editorGrid: {
      bgEditor: "#282c34",
      bgGridHeader: "#21252b",
      bgGridRowAlt: "#2c313a",
      bgGridRowHover: "#323842",
      textGridCell: "#abb2bf",
      textNullBadge: "#7f848e",
      syntaxKeyword: "#c678dd",
      syntaxType: "#e5c07b",
      syntaxString: "#98c379",
      statusConnected: "#98c379",
      statusWarning: "#e5c07b",
      statusError: "#e06c75",
    },
  },
  {
    id: "dracula",
    name: "Dracula",
    mode: "dark",
    isBuiltIn: true,
    appUi: {
      bgApp: "#21222c",
      bgSurface: "#282a36",
      bgElevated: "#343746",
      borderSubtle: "#44475a",
      accentPrimary: "#bd93f9",
      accentOnPrimary: "#21222c",
      accentSoft: "#382f52",
      accentText: "#bd93f9",
      textPrimary: "#f8f8f2",
      textMuted: "#9099b2",
    },
    editorGrid: {
      bgEditor: "#282a36",
      bgGridHeader: "#21222c",
      bgGridRowAlt: "#2e303e",
      bgGridRowHover: "#3a3d4e",
      textGridCell: "#f8f8f2",
      textNullBadge: "#6272a4",
      syntaxKeyword: "#ff79c6",
      syntaxType: "#8be9fd",
      syntaxString: "#f1fa8c",
      statusConnected: "#50fa7b",
      statusWarning: "#ffb86c",
      statusError: "#ff5555",
    },
  },
  {
    id: "catppuccin-mocha",
    name: "Catppuccin Mocha",
    mode: "dark",
    isBuiltIn: true,
    appUi: {
      bgApp: "#181825",
      bgSurface: "#1e1e2e",
      bgElevated: "#313244",
      borderSubtle: "#45475a",
      accentPrimary: "#cba6f7",
      accentOnPrimary: "#11111b",
      accentSoft: "#332a47",
      accentText: "#cba6f7",
      textPrimary: "#cdd6f4",
      textMuted: "#a6adc8",
    },
    editorGrid: {
      bgEditor: "#1e1e2e",
      bgGridHeader: "#181825",
      bgGridRowAlt: "#242436",
      bgGridRowHover: "#313244",
      textGridCell: "#cdd6f4",
      textNullBadge: "#7f849c",
      syntaxKeyword: "#cba6f7",
      syntaxType: "#f9e2af",
      syntaxString: "#a6e3a1",
      statusConnected: "#a6e3a1",
      statusWarning: "#fab387",
      statusError: "#f38ba8",
    },
  },
  {
    id: "catppuccin-latte",
    name: "Catppuccin Latte",
    mode: "light",
    isBuiltIn: true,
    appUi: {
      bgApp: "#e6e9ef",
      bgSurface: "#eff1f5",
      bgElevated: "#dce0e8",
      borderSubtle: "#ccd0da",
      accentPrimary: "#8839ef",
      accentOnPrimary: "#ffffff",
      accentSoft: "#e5dcf7",
      accentText: "#8839ef",
      textPrimary: "#4c4f69",
      textMuted: "#6c6f85",
    },
    editorGrid: {
      bgEditor: "#eff1f5",
      bgGridHeader: "#e6e9ef",
      bgGridRowAlt: "#e9ecf2",
      bgGridRowHover: "#dce0e8",
      textGridCell: "#4c4f69",
      textNullBadge: "#8c8fa1",
      syntaxKeyword: "#8839ef",
      syntaxType: "#df8e1d",
      syntaxString: "#40a02b",
      statusConnected: "#40a02b",
      statusWarning: "#fe640b",
      statusError: "#d20f39",
    },
  },
  {
    id: "github-dark",
    name: "GitHub Dark",
    mode: "dark",
    isBuiltIn: true,
    appUi: {
      bgApp: "#010409",
      bgSurface: "#0d1117",
      bgElevated: "#161b22",
      borderSubtle: "#30363d",
      accentPrimary: "#58a6ff",
      accentOnPrimary: "#0d1117",
      accentSoft: "#1a2b42",
      accentText: "#58a6ff",
      textPrimary: "#e6edf3",
      textMuted: "#8b949e",
    },
    editorGrid: {
      bgEditor: "#0d1117",
      bgGridHeader: "#161b22",
      bgGridRowAlt: "#12171e",
      bgGridRowHover: "#1c232c",
      textGridCell: "#e6edf3",
      textNullBadge: "#8b949e",
      syntaxKeyword: "#ff7b72",
      syntaxType: "#79c0ff",
      syntaxString: "#a5d6ff",
      statusConnected: "#3fb950",
      statusWarning: "#d29922",
      statusError: "#f85149",
    },
  },
  {
    id: "github-light",
    name: "GitHub Light",
    mode: "light",
    isBuiltIn: true,
    appUi: {
      bgApp: "#f6f8fa",
      bgSurface: "#ffffff",
      bgElevated: "#eaeef2",
      borderSubtle: "#d0d7de",
      accentPrimary: "#0969da",
      accentOnPrimary: "#ffffff",
      accentSoft: "#ddf4ff",
      accentText: "#0969da",
      textPrimary: "#1f2328",
      textMuted: "#656d76",
    },
    editorGrid: {
      bgEditor: "#ffffff",
      bgGridHeader: "#f6f8fa",
      bgGridRowAlt: "#f9fbfd",
      bgGridRowHover: "#eaeef2",
      textGridCell: "#1f2328",
      textNullBadge: "#656d76",
      syntaxKeyword: "#cf222e",
      syntaxType: "#0550ae",
      syntaxString: "#0a3069",
      statusConnected: "#1a7f37",
      statusWarning: "#9a6700",
      statusError: "#cf222e",
    },
  },
];

export function applyThemeToDocument(theme: ThemeDefinition): void {
  const root = document.documentElement;
  root.classList.toggle("dark", theme.mode === "dark");

  const vars: Record<string, string> = {
    "--bg-app": theme.appUi.bgApp,
    "--bg-surface": theme.appUi.bgSurface,
    "--bg-elevated": theme.appUi.bgElevated,
    "--border-subtle": theme.appUi.borderSubtle,
    "--accent-primary": theme.appUi.accentPrimary,
    "--accent-on-primary": theme.appUi.accentOnPrimary,
    "--accent-soft": theme.appUi.accentSoft,
    "--accent-text": theme.appUi.accentText,
    "--text-primary": theme.appUi.textPrimary,
    "--text-muted": theme.appUi.textMuted,
    "--bg-editor": theme.editorGrid.bgEditor,
    "--bg-grid-header": theme.editorGrid.bgGridHeader,
    "--bg-grid-row-alt": theme.editorGrid.bgGridRowAlt,
    "--bg-grid-row-hover": theme.editorGrid.bgGridRowHover,
    "--text-grid-cell": theme.editorGrid.textGridCell,
    "--text-null-badge": theme.editorGrid.textNullBadge,
    "--syntax-keyword": theme.editorGrid.syntaxKeyword,
    "--syntax-type": theme.editorGrid.syntaxType,
    "--syntax-string": theme.editorGrid.syntaxString,
    "--status-connected": theme.editorGrid.statusConnected,
    "--status-warning": theme.editorGrid.statusWarning,
    "--status-error": theme.editorGrid.statusError,
  };

  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
}
