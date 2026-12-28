const { app, BrowserWindow, clipboard, globalShortcut, ipcMain, screen, shell, systemPreferences } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");

const DEFAULTS = {
  studioUrl: process.env.STYLELESS_STUDIO_URL || process.env.VOXFORGE_STUDIO_URL || "http://127.0.0.1:3000",
  toggleHotkey: "CommandOrControl+Shift+Space",
  pttHotkey: "Alt+Space",
  sourceLang: "auto",
  targetLang: "zh-TW",
  translate: false,
  profile: "slack",
  mode: "local-free",
  asrModel: "qwen3-asr-1.7b",
  llmModel: "qwen3:8b",
  groqKey: "",
  openaiKey: "",
  anthropicKey: "",
  onboarded: false,
};

let hud;
let settingsWin;
let config = { ...DEFAULTS };
let lastFrontApp = "";

function configPath() {
  return path.join(app.getPath("userData"), "stypeless-config.json");
}

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), "utf8"));
    config = { ...DEFAULTS, ...raw };
  } catch {
    config = { ...DEFAULTS };
  }
}

function saveConfig(patch = {}) {
  config = { ...config, ...patch };
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
  hud?.webContents.send("config-updated", publicConfig());
  settingsWin?.webContents.send("config-updated", publicConfig());
  registerHotkeys();
  return publicConfig();
}

function publicConfig() {
  return {
    ...config,
    groqKey: config.groqKey ? "********" : "",
    openaiKey: config.openaiKey ? "********" : "",
    anthropicKey: config.anthropicKey ? "********" : "",
    hasGroqKey: Boolean(config.groqKey),
    hasOpenaiKey: Boolean(config.openaiKey),
    hasAnthropicKey: Boolean(config.anthropicKey),
  };
}

function createHud() {
  const display = screen.getPrimaryDisplay().workArea;
  hud = new BrowserWindow({
    width: 460,
    height: 168,
    x: Math.round(display.x + display.width / 2 - 230),
    y: display.y + 36,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    type: process.platform === "darwin" ? "panel" : "toolbar",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  hud.setAlwaysOnTop(true, "screen-saver");
  hud.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  hud.loadFile(path.join(__dirname, "hud.html"));
}

function createSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 760,
    height: 720,
    title: "Stypeless",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  settingsWin.loadFile(path.join(__dirname, "settings.html"));
}

function pasteClipboard() {
  const platform = process.platform;
  if (platform === "darwin") {
    execFile("osascript", ["-e", 'tell application "System Events" to keystroke "v" using command down']);
    return;
  }
  if (platform === "win32") {
    execFile("powershell", ["-NoProfile", "-Command", "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^v')"]);
    return;
  }
  execFile("xdotool", ["key", "ctrl+v"], () => undefined);
}

function registerHotkeys() {
  globalShortcut.unregisterAll();
  const toggleOk = globalShortcut.register(config.toggleHotkey || DEFAULTS.toggleHotkey, () => {
    hud?.webContents.send("toggle-dictation");
    hud?.showInactive();
  });
  const pttOk = globalShortcut.register(config.pttHotkey || DEFAULTS.pttHotkey, () => {
    hud?.webContents.send("ptt-dictation");
    hud?.showInactive();
  });
  if (!toggleOk) console.error("Failed to register toggle hotkey", config.toggleHotkey);
  if (!pttOk) console.error("Failed to register PTT hotkey", config.pttHotkey);
}

async function probe(url) {
  const started = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1200) });
    return { ok: response.ok || response.status === 404 || response.status === 405, latencyMs: Date.now() - started };
  } catch {
    return { ok: false, latencyMs: Date.now() - started };
  }
}

app.whenReady().then(() => {
  loadConfig();
  createHud();
  registerHotkeys();
  if (!config.onboarded) createSettings();
});

ipcMain.handle("get-config", () => publicConfig());
ipcMain.handle("save-config", (_event, patch) => {
  const next = { ...patch };
  for (const key of ["groqKey", "openaiKey", "anthropicKey"]) {
    if (next[key] === "********") delete next[key];
  }
  return saveConfig(next);
});

ipcMain.handle("commit-text", async (_event, text) => {
  const previous = clipboard.readText();
  clipboard.writeText(String(text ?? ""));
  pasteClipboard();
  setTimeout(() => {
    clipboard.writeText(previous);
  }, 450);
  return { ok: true };
});

ipcMain.handle("detect-active-app", async () => {
  if (process.platform === "darwin") {
    return await new Promise((resolve) => {
      execFile("osascript", ["-e", 'tell application "System Events" to get name of first application process whose frontmost is true'], (error, stdout) => {
        lastFrontApp = error ? lastFrontApp || "Active app" : stdout.trim();
        resolve(lastFrontApp);
      });
    });
  }
  if (process.platform === "win32") {
    return await new Promise((resolve) => {
      execFile("powershell", ["-NoProfile", "-Command", "(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).ProcessName"], (error, stdout) => {
        resolve(error ? "Active app" : stdout.trim() || "Active app");
      });
    });
  }
  return await new Promise((resolve) => {
    execFile("xdotool", ["getactivewindow", "getwindowname"], (error, stdout) => {
      resolve(error ? "Unknown app" : stdout.trim());
    });
  });
});

ipcMain.handle("get-health", async () => {
  const asr = await probe("http://127.0.0.1:8000/v1/models");
  const whisper = asr.ok ? asr : await probe("http://127.0.0.1:8178/v1/models");
  const llm = await probe("http://127.0.0.1:11434/api/tags");
  return {
    asr: { status: whisper.ok ? "healthy" : "unreachable", latencyMs: whisper.latencyMs },
    llm: { status: llm.ok ? "healthy" : "unreachable", latencyMs: llm.latencyMs },
    mode: whisper.ok || llm.ok ? "local-free" : config.groqKey || config.openaiKey || config.anthropicKey ? "cloud-turbo" : "rules",
  };
});

ipcMain.handle("get-permissions", async () => {
  if (process.platform !== "darwin") {
    return { microphone: "unknown", accessibility: "unknown" };
  }
  return {
    microphone: systemPreferences.getMediaAccessStatus("microphone"),
    accessibility: systemPreferences.isTrustedAccessibilityClient(false) ? "granted" : "denied",
  };
});

ipcMain.handle("open-setup-docs", async () => {
  await shell.openPath(path.join(__dirname, "..", "..", "..", "scripts"));
  return { ok: true };
});

app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("activate", () => {
  if (!hud) createHud();
  createSettings();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
