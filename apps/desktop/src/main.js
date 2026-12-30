const { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, nativeImage, safeStorage, screen, session, shell, systemPreferences, Tray } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { execFile, spawn } = require("node:child_process");
const { createClipboardRestoreController } = require("./clipboard-restore");
const { transcribeWithRouting } = require("./asr-routing");
const { mapContextToProfile, normalizeContext, summarizeContext } = require("./app-profile");
const { clampLlmTimeoutMs, polishWithFallback } = require("./llm-timeout");
const { createMacHelperClient, osascriptFrontApp, osascriptPaste } = require("./mac-helper");
const { shouldUseNativePtt, hotkeysChanged } = require("./hotkeys");
const { shouldFallbackToOsascript, pasteFailureNotice } = require("./paste-policy");
const { buildTrayMenuTemplate, loginItemSettings, normalizeDictationStatus } = require("./tray-menu");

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
  launchAtLogin: false,
  llmTimeoutMs: 3000,
};

const CONFIG_KEYS = new Set([
  "studioUrl",
  "toggleHotkey",
  "pttHotkey",
  "sourceLang",
  "targetLang",
  "translate",
  "profile",
  "mode",
  "asrModel",
  "llmModel",
  "groqKey",
  "openaiKey",
  "anthropicKey",
  "onboarded",
  "launchAtLogin",
  "llmTimeoutMs",
]);

let hud;
let settingsWin;
let tray;
let config = { ...DEFAULTS };
let lastFrontApp = "";
let lastContext = normalizeContext({});
let asrChild = null;
let asrStartPromise = null;
let pasteQueue = Promise.resolve();
let dictationStatus = "idle";
let pttFallbackArmed = false;
let pttActive = false;
let helperListenersBound = false;
const clipboardRestore = createClipboardRestoreController();
const macHelper = createMacHelperClient();
let warmupSnapshot = {
  asr: "cold",
  llm: "cold",
  modelWarm: false,
  detail: "Local models have not been warmed yet.",
};

function configPath() {
  return path.join(app.getPath("userData"), "stypeless-config.json");
}

function encryptSecret(value) {
  if (!value) return "";
  if (!safeStorage.isEncryptionAvailable()) return value;
  return `enc:${safeStorage.encryptString(value).toString("base64")}`;
}

function decryptSecret(value) {
  if (!value) return "";
  if (!String(value).startsWith("enc:")) return String(value);
  try {
    return safeStorage.decryptString(Buffer.from(String(value).slice(4), "base64"));
  } catch {
    return "";
  }
}

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), "utf8"));
    config = {
      ...DEFAULTS,
      ...raw,
      groqKey: decryptSecret(raw.groqKey),
      openaiKey: decryptSecret(raw.openaiKey),
      anthropicKey: decryptSecret(raw.anthropicKey),
      llmTimeoutMs: clampLlmTimeoutMs(raw.llmTimeoutMs ?? DEFAULTS.llmTimeoutMs),
      launchAtLogin: Boolean(raw.launchAtLogin),
    };
  } catch {
    config = { ...DEFAULTS };
  }
}

function persistConfig() {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  const stored = {
    ...config,
    groqKey: encryptSecret(config.groqKey),
    openaiKey: encryptSecret(config.openaiKey),
    anthropicKey: encryptSecret(config.anthropicKey),
  };
  fs.writeFileSync(configPath(), JSON.stringify(stored, null, 2), { mode: 0o600 });
}

function isAllowedStudioUrl(value) {
  try {
    const url = new URL(String(value));
    return (url.protocol === "http:" || url.protocol === "https:") && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  } catch {
    return false;
  }
}

function sanitizePatch(patch = {}) {
  const next = {};
  for (const [key, value] of Object.entries(patch)) {
    if (!CONFIG_KEYS.has(key)) continue;
    if (key === "studioUrl" && !isAllowedStudioUrl(value)) continue;
    if (key === "llmTimeoutMs") {
      next[key] = clampLlmTimeoutMs(value);
      continue;
    }
    if (key === "launchAtLogin") {
      next[key] = Boolean(value);
      continue;
    }
    next[key] = value;
  }
  return next;
}

function applyLoginItemSettings(openAtLogin = config.launchAtLogin) {
  try {
    app.setLoginItemSettings(loginItemSettings(openAtLogin));
  } catch (error) {
    console.error("setLoginItemSettings failed", error);
  }
}

function saveConfig(patch = {}) {
  const previous = { toggleHotkey: config.toggleHotkey, pttHotkey: config.pttHotkey };
  config = { ...config, ...sanitizePatch(patch) };
  persistConfig();
  applyLoginItemSettings(config.launchAtLogin);
  hud?.webContents.send("config-updated", publicConfig());
  settingsWin?.webContents.send("config-updated", publicConfig());
  if (hotkeysChanged(previous, config)) registerHotkeys();
  refreshTray();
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
    warmup: warmupSnapshot,
    launchAtLogin: Boolean(config.launchAtLogin),
    llmTimeoutMs: clampLlmTimeoutMs(config.llmTimeoutMs),
  };
}

function studioUrl(pathname) {
  return `${String(config.studioUrl || DEFAULTS.studioUrl).replace(/\/$/, "")}${pathname}`;
}

async function studioFetch(pathname, init = {}) {
  const response = await fetch(studioUrl(pathname), {
    ...init,
    signal: init.signal || AbortSignal.timeout(init.timeoutMs || 45000),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

function broadcastWarmup() {
  hud?.webContents.send("warmup-updated", warmupSnapshot);
  settingsWin?.webContents.send("warmup-updated", warmupSnapshot);
}

function asrScriptPath() {
  const candidates = [
    path.join(process.resourcesPath || "", "scripts", "local-asr-server.mjs"),
    path.join(__dirname, "..", "..", "..", "scripts", "local-asr-server.mjs"),
  ];
  return candidates.find((candidate) => candidate && fs.existsSync(candidate));
}

async function probe(url) {
  const started = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1200) });
    return { ok: response.ok, latencyMs: Date.now() - started, status: response.status };
  } catch {
    return { ok: false, latencyMs: Date.now() - started, status: 0 };
  }
}

function augmentedPath() {
  const extras = process.platform === "win32" ? [] : ["/opt/homebrew/bin", "/usr/local/bin"];
  return [...extras, process.env.PATH || ""].filter(Boolean).join(path.delimiter);
}

function whisperLanguage(language) {
  const value = String(language || "auto");
  if (value === "zh-TW" || value === "zh-CN" || value === "zh-Hant" || value === "zh-Hans") return "zh";
  return value;
}

function buildTranscribeForm(payload, bytes, language) {
  const form = new FormData();
  const mimeType = payload?.mimeType || "audio/wav";
  form.set("file", new Blob([bytes], { type: mimeType }), payload?.filename || "speech.wav");
  form.set("language", language || payload?.language || config.sourceLang || "auto");
  form.set("mode", payload?.mode || config.mode || "local-free");
  return form;
}

async function asrDaemonListening() {
  try {
    const response = await fetch("http://127.0.0.1:8178/health", { signal: AbortSignal.timeout(800) });
    return response.status === 200 || response.status === 503;
  } catch {
    return false;
  }
}

async function asrHealthy() {
  try {
    const response = await fetch("http://127.0.0.1:8178/health", { signal: AbortSignal.timeout(1200) });
    const body = await response.json().catch(() => ({}));
    if (response.ok && body.ready !== false && body.modelWarm !== false) return true;
  } catch {
    // fall through to other local backends
  }
  const models = await probe("http://127.0.0.1:8000/v1/models");
  if (models.ok) return true;
  return false;
}

async function readLocalAsrHealth() {
  try {
    const response = await fetch("http://127.0.0.1:8178/health", { signal: AbortSignal.timeout(1200) });
    const body = await response.json().catch(() => ({}));
    return {
      listening: response.status === 200 || response.status === 503,
      ready: response.ok && body.ready !== false && body.modelWarm !== false,
      status: String(body.status || ""),
      body,
    };
  } catch {
    return { listening: false, ready: false, status: "", body: {} };
  }
}

function asrTerminalFailure(status) {
  return status === "unavailable" || status === "failed";
}

async function waitForAsrReady(timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await asrHealthy()) return true;
    const health = await readLocalAsrHealth();
    if (health.listening && asrTerminalFailure(health.status)) return false;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
}

async function ensureAsrDaemon() {
  if (await asrHealthy()) return { started: false };
  if (asrStartPromise) return asrStartPromise;
  const existing = await readLocalAsrHealth();
  if (existing.listening) {
    if (asrTerminalFailure(existing.status)) {
      return { started: false, error: "local ASR model is not available" };
    }
    const ready = await waitForAsrReady(15000);
    return ready ? { started: false } : { started: false, error: "local ASR daemon is still warming" };
  }
  asrStartPromise = (async () => {
    const script = asrScriptPath();
    if (!script) {
      asrStartPromise = null;
      return { started: false, error: "local ASR script missing" };
    }
    asrChild = spawn(process.execPath, [script], {
      env: {
        ...process.env,
        PATH: augmentedPath(),
        ELECTRON_RUN_AS_NODE: "1",
        STYLELESS_ASR_PORT: "8178",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    asrChild.on("exit", () => {
      asrChild = null;
      asrStartPromise = null;
    });
    if (await waitForAsrReady(15000)) return { started: true };
    const after = await readLocalAsrHealth();
    if (after.listening && after.status === "warming") {
      asrStartPromise = null;
      return { started: true, warming: true };
    }
    if (asrChild) {
      try {
        asrChild.kill();
      } catch {
        // already exited
      }
      asrChild = null;
    }
    asrStartPromise = null;
    return { started: false, error: "local ASR daemon did not become ready" };
  })();
  return asrStartPromise;
}

async function warmupModels() {
  warmupSnapshot = { ...warmupSnapshot, asr: "warming", llm: "warming", detail: "Warming local ASR and LLM…" };
  broadcastWarmup();
  try {
    await ensureAsrDaemon();
    const result = await studioFetch("/api/providers/warmup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ force: false }),
      timeoutMs: 45000,
    });
    if (result.ok) warmupSnapshot = result.data;
    else {
      const local = await asrHealthy();
      warmupSnapshot = {
        asr: local ? "warm" : "unreachable",
        llm: "unreachable",
        modelWarm: local,
        detail: local ? "Local ASR daemon is warm; studio warmup endpoint is unavailable." : "Studio warmup endpoint is unavailable.",
      };
    }
  } catch (error) {
    warmupSnapshot = {
      asr: "unreachable",
      llm: "unreachable",
      modelWarm: false,
      detail: error instanceof Error ? error.message : "Warmup failed",
    };
  }
  broadcastWarmup();
  return warmupSnapshot;
}

function hardenWindow(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) event.preventDefault();
  });
}

function createHud() {
  const display = screen.getPrimaryDisplay().workArea;
  hud = new BrowserWindow({
    width: 500,
    height: 188,
    x: Math.round(display.x + display.width / 2 - 250),
    y: display.y + 36,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    focusable: true,
    hasShadow: false,
    type: process.platform === "darwin" ? "panel" : "toolbar",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  hud.setAlwaysOnTop(true, "screen-saver");
  hud.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  hardenWindow(hud);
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
    height: 820,
    title: "Stypeless",
    icon: path.join(__dirname, "..", "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  hardenWindow(settingsWin);
  settingsWin.loadFile(path.join(__dirname, "settings.html"));
}

function trayIcon() {
  const iconPath = path.join(__dirname, "..", "build", "icon.png");
  const image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) return nativeImage.createEmpty();
  const resized = image.resize({ width: 18, height: 18 });
  if (process.platform === "darwin") resized.setTemplateImage(true);
  return resized;
}

function refreshTray() {
  if (!tray) return;
  const template = buildTrayMenuTemplate({
    status: dictationStatus,
    launchAtLogin: Boolean(config.launchAtLogin),
    handlers: {
      openSettings: () => createSettings(),
      toggleLaunchAtLogin: (item) => {
        saveConfig({ launchAtLogin: Boolean(item.checked) });
      },
      quit: () => app.quit(),
    },
  });
  tray.setToolTip(`Stypeless · ${dictationStatus}`);
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  if (tray) {
    refreshTray();
    return tray;
  }
  try {
    tray = new Tray(trayIcon());
    tray.on("click", () => {
      hud?.showInactive();
    });
    refreshTray();
    return tray;
  } catch (error) {
    console.error("tray unavailable", error);
    tray = null;
    return null;
  }
}

async function pasteClipboard() {
  const platform = process.platform;
  if (platform === "darwin") {
    if (!systemPreferences.isTrustedAccessibilityClient(false)) {
      systemPreferences.isTrustedAccessibilityClient(true);
      return { ok: false, error: "accessibility_denied" };
    }
    if (macHelper.isReady()) {
      const native = await macHelper.request("paste", {}, 800);
      if (native?.ok) return { ok: true, via: "native" };
      if (!shouldFallbackToOsascript({ helperReady: true, native })) {
        return pasteFailureNotice(native);
      }
    }
    return osascriptPaste();
  }
  if (platform === "win32") {
    return await new Promise((resolve) => {
      execFile("powershell", ["-NoProfile", "-Command", "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^v')"], (error) => {
        resolve(error ? { ok: false, error: error.message } : { ok: true });
      });
    });
  }
  return await new Promise((resolve) => {
    execFile("xdotool", ["key", "ctrl+v"], (error) => {
      resolve(error ? { ok: false, error: error.message } : { ok: true });
    });
  });
}

function emitPtt(phase) {
  pttActive = phase === "down";
  if (phase === "down") hud?.webContents.send("ptt-down");
  else hud?.webContents.send("ptt-up");
  hud?.showInactive();
}

function registerHotkeys() {
  globalShortcut.unregisterAll();
  const toggleOk = globalShortcut.register(config.toggleHotkey || DEFAULTS.toggleHotkey, () => {
    hud?.webContents.send("toggle-dictation");
    hud?.showInactive();
  });
  if (!toggleOk) console.error("Failed to register toggle hotkey", config.toggleHotkey);

  const nativePtt = shouldUseNativePtt({ platform: process.platform, helperReady: macHelper.isReady() });
  if (nativePtt) {
    macHelper.request("watchPtt", { hotkey: config.pttHotkey || DEFAULTS.pttHotkey }, 1500).then(async (result) => {
      if (!result?.ok) {
        await macHelper.request("unwatchPtt", {}, 800);
        registerFallbackPtt();
      }
    });
    return;
  }
  registerFallbackPtt();
}

function registerFallbackPtt() {
  const pttOk = globalShortcut.register(config.pttHotkey || DEFAULTS.pttHotkey, () => {
    if (!pttFallbackArmed) {
      pttFallbackArmed = true;
      emitPtt("down");
      return;
    }
    pttFallbackArmed = false;
    emitPtt("up");
  });
  if (!pttOk) console.error("Failed to register PTT hotkey", config.pttHotkey);
}

function grantMediaPermissions() {
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    const url = wc.getURL();
    const trusted = url.includes("hud.html");
    callback(trusted && (permission === "media" || permission === "microphone" || permission === "audioCapture"));
  });
}

function assertTrustedSender(event) {
  const url = event.sender.getURL();
  if (!url.startsWith("file://") || (!url.includes("hud.html") && !url.includes("settings.html"))) {
    throw new Error("untrusted_ipc_sender");
  }
}

function bindHelperListeners() {
  if (helperListenersBound) return;
  helperListenersBound = true;
  macHelper.on("ptt-down", () => emitPtt("down"));
  macHelper.on("ptt-up", () => {
    pttFallbackArmed = false;
    emitPtt("up");
  });
  macHelper.on("exit", () => {
    if (pttActive) emitPtt("up");
    registerHotkeys();
  });
  macHelper.on("restarted", () => {
    registerHotkeys();
  });
}

async function startNativeHelper() {
  if (process.platform !== "darwin") return { ok: false, error: "not_darwin" };
  bindHelperListeners();
  const started = await macHelper.start();
  if (!started.ok) return started;
  return started;
}

async function refreshNativePttIfTrusted() {
  if (process.platform !== "darwin") return;
  if (!systemPreferences.isTrustedAccessibilityClient(false)) return;
  if (!macHelper.isReady()) {
    await startNativeHelper();
  }
  if (macHelper.isReady()) registerHotkeys();
}

async function readActiveContext() {
  if (process.platform === "darwin" && macHelper.isReady()) {
    const result = await macHelper.request("context", {}, 800);
    if (result?.ok && result.context) {
      lastContext = normalizeContext(result.context, lastFrontApp || "Active app");
      lastFrontApp = lastContext.appName;
      return lastContext;
    }
  }
  if (process.platform === "darwin") {
    const fallback = await osascriptFrontApp();
    lastContext = normalizeContext(fallback, lastFrontApp || "Active app");
    lastFrontApp = lastContext.appName;
    return lastContext;
  }
  if (process.platform === "win32") {
    const name = await new Promise((resolve) => {
      execFile(
        "powershell",
        ["-NoProfile", "-Command", "Add-Type @'\nusing System;\nusing System.Runtime.InteropServices;\nusing System.Text;\npublic class Fg {\n  [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow();\n  [DllImport(\"user32.dll\")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);\n}\n'@; $sb = New-Object System.Text.StringBuilder 512; [void][Fg]::GetWindowText([Fg]::GetForegroundWindow(), $sb, $sb.Capacity); $sb.ToString()"],
        (error, stdout) => {
          resolve(error ? "Active app" : stdout.trim() || "Active app");
        },
      );
    });
    lastContext = normalizeContext({ appName: name, source: "win32" }, "Active app");
    return lastContext;
  }
  const name = await new Promise((resolve) => {
    execFile("xdotool", ["getactivewindow", "getwindowname"], (error, stdout) => {
      resolve(error ? "Unknown app" : stdout.trim());
    });
  });
  lastContext = normalizeContext({ appName: name, source: "xdotool" }, "Unknown app");
  return lastContext;
}

async function transcribeStudio(payload, bytes) {
  return studioFetch("/api/transcribe", {
    method: "POST",
    body: buildTranscribeForm(payload, bytes),
    timeoutMs: 60000,
  });
}

async function transcribeQwen(payload, bytes) {
  const qwen = await fetch("http://127.0.0.1:8000/v1/audio/transcriptions", {
    method: "POST",
    body: buildTranscribeForm(payload, bytes),
    signal: AbortSignal.timeout(60000),
  });
  const data = await qwen.json().catch(() => ({}));
  return { ok: qwen.ok, status: qwen.status, data };
}

async function transcribeWhisper(payload, bytes) {
  const local = await fetch("http://127.0.0.1:8178/inference", {
    method: "POST",
    body: buildTranscribeForm(payload, bytes, whisperLanguage(payload?.language || config.sourceLang || "auto")),
    signal: AbortSignal.timeout(60000),
  });
  const data = await local.json().catch(() => ({}));
  return { ok: local.ok, status: local.status, data };
}

app.whenReady().then(async () => {
  loadConfig();
  applyLoginItemSettings(Boolean(config.launchAtLogin));
  grantMediaPermissions();
  if (process.platform === "darwin") {
    systemPreferences.askForMediaAccess("microphone").catch(() => undefined);
  }
  createHud();
  createTray();
  await startNativeHelper();
  registerHotkeys();
  if (!config.onboarded) createSettings();
  warmupModels().catch((error) => console.error("warmup failed", error));
});

ipcMain.handle("get-config", (event) => {
  assertTrustedSender(event);
  return publicConfig();
});
ipcMain.handle("save-config", (event, patch) => {
  assertTrustedSender(event);
  const next = sanitizePatch(patch);
  for (const key of ["groqKey", "openaiKey", "anthropicKey"]) {
    if (next[key] === "********") delete next[key];
  }
  return saveConfig(next);
});

ipcMain.handle("commit-text", async (event, text) => {
  assertTrustedSender(event);
  const started = Date.now();
  const run = pasteQueue.then(async () => {
    const { generation, snapshot } = clipboardRestore.begin(() => ({
      text: clipboard.readText(),
      html: clipboard.readHTML(),
    }));
    const previousText = snapshot?.text ?? "";
    const previousHtml = snapshot?.html ?? "";
    const next = String(text ?? "");
    clipboard.writeText(next);
    const pasted = await pasteClipboard();
    if (!pasted.ok) {
      return {
        ...pasted,
        pasteMs: Date.now() - started,
        clipboardPreserved: true,
        hint: "Copied to clipboard — press Cmd+V to paste",
      };
    }
    clipboardRestore.schedule(generation, () => {
      if (clipboard.readText() === next) {
        if (previousHtml) clipboard.write({ text: previousText, html: previousHtml });
        else clipboard.writeText(previousText);
      }
    }, 700);
    return { ...pasted, pasteMs: Date.now() - started };
  });
  pasteQueue = run.catch(() => undefined);
  return run;
});

ipcMain.handle("detect-active-app", async (event) => {
  assertTrustedSender(event);
  return readActiveContext();
});

ipcMain.handle("map-active-profile", async (event, context) => {
  assertTrustedSender(event);
  const normalized = normalizeContext(context || lastContext, lastFrontApp || "Active app");
  const mapped = mapContextToProfile(normalized, config.profile || "slack");
  return {
    ...mapped,
    label: summarizeContext(normalized),
    context: normalized,
  };
});

ipcMain.handle("get-health", async (event) => {
  assertTrustedSender(event);
  const asr = await probe("http://127.0.0.1:8000/v1/models");
  const whisperHealth = await probe("http://127.0.0.1:8178/health");
  const whisper = asr.ok ? asr : whisperHealth.ok ? whisperHealth : await probe("http://127.0.0.1:8178/");
  const llm = await probe("http://127.0.0.1:11434/api/tags");
  return {
    asr: { status: whisper.ok ? "healthy" : "unreachable", latencyMs: whisper.latencyMs, warm: warmupSnapshot.asr },
    llm: { status: llm.ok ? "healthy" : "unreachable", latencyMs: llm.latencyMs, warm: warmupSnapshot.llm },
    warmup: warmupSnapshot,
    helper: { ready: macHelper.isReady(), available: macHelper.available() },
    mode: whisper.ok || llm.ok ? "local-free" : config.groqKey || config.openaiKey || config.anthropicKey ? "cloud-turbo" : "rules",
  };
});

ipcMain.handle("get-warmup", (event) => {
  assertTrustedSender(event);
  return warmupSnapshot;
});
ipcMain.handle("warmup-models", (event) => {
  assertTrustedSender(event);
  return warmupModels();
});

ipcMain.handle("transcribe-audio", async (event, payload) => {
  assertTrustedSender(event);
  await ensureAsrDaemon();
  const rawBuffer = payload?.buffer;
  const bytes = Buffer.isBuffer(rawBuffer)
    ? rawBuffer
    : rawBuffer instanceof Uint8Array
      ? Buffer.from(rawBuffer)
      : Buffer.from(rawBuffer || []);
  return transcribeWithRouting({
    mode: payload?.mode || config.mode || "local-free",
    studio: () => transcribeStudio(payload, bytes),
    qwen: () => transcribeQwen(payload, bytes),
    whisper: () => transcribeWhisper(payload, bytes),
  });
});

async function localDictate(payload = {}) {
  const raw = String(payload.text || "");
  try {
    const candidates = [
      path.join(__dirname, "..", "..", "..", "packages", "core", "dist", "bundle.mjs"),
      path.join(process.resourcesPath || "", "core", "index.mjs"),
      path.join(process.resourcesPath || "", "core", "bundle.mjs"),
      path.join(__dirname, "..", "..", "..", "packages", "core", "dist", "index.js"),
      path.join(process.resourcesPath || "", "core", "index.js"),
    ];
    for (const candidate of candidates) {
      if (!candidate || !fs.existsSync(candidate)) continue;
      const core = await import(require("node:url").pathToFileURL(candidate).href);
      const result = core.runPipeline(raw, {
        sourceLang: payload.sourceLang || "auto",
        targetLang: payload.translate ? payload.targetLang : undefined,
        profile: payload.profile || "slack",
        translate: Boolean(payload.translate),
        redactPii: false,
      });
      return { ok: true, status: 200, data: { ...result, polished: result.polished, mode: "rules", provider: "desktop-core" } };
    }
  } catch (error) {
    return {
      ok: true,
      status: 200,
      data: {
        raw,
        polished: raw,
        mode: "rules",
        provider: "desktop-raw-fallback",
        error: error instanceof Error ? error.message : "core_fallback_failed",
      },
    };
  }
  return {
    ok: true,
    status: 200,
    data: { raw, polished: raw, mode: "rules", provider: "desktop-raw-fallback" },
  };
}

ipcMain.handle("dictate-text", async (event, payload) => {
  assertTrustedSender(event);
  const timeoutMs = clampLlmTimeoutMs(payload?.llmTimeoutMs ?? config.llmTimeoutMs);
  const rules = await localDictate(payload || {});
  const rulesText = rules?.data?.polished || payload?.text || "";
  const polished = await polishWithFallback({
    rulesText,
    timeoutMs,
    polish: async () => {
      const remote = await studioFetch("/api/dictate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...(payload || {}), llmTimeoutMs: timeoutMs }),
        timeoutMs: timeoutMs + 400,
      });
      if (!remote.ok) throw new Error(remote.data?.error || "dictate_failed");
      return {
        text: remote.data?.polished || rulesText,
        polished: remote.data?.polished || rulesText,
        used: Boolean(remote.data?.llmUsed),
        llmUsed: Boolean(remote.data?.llmUsed),
        provider: remote.data?.provider,
        telemetry: remote.data?.telemetry,
        data: remote.data,
      };
    },
  });
  if (polished.data?.data) {
    return {
      ok: true,
      status: 200,
      data: {
        ...rules.data,
        ...polished.data.data,
        polished: polished.text,
        telemetry: {
          ...(polished.data.data.telemetry || {}),
          llmMs: polished.llmMs,
          llmTimedOut: Boolean(polished.timedOut),
        },
      },
    };
  }
  return {
    ok: true,
    status: 200,
    data: {
      ...rules.data,
      polished: polished.text || rulesText,
      mode: "rules",
      provider: polished.provider || "desktop-core",
      llmUsed: false,
      telemetry: { llmMs: polished.llmMs || 0, llmTimedOut: Boolean(polished.timedOut) },
    },
  };
});

ipcMain.handle("get-permissions", async (event) => {
  assertTrustedSender(event);
  if (process.platform !== "darwin") {
    return { microphone: "unknown", accessibility: "unknown" };
  }
  return {
    microphone: systemPreferences.getMediaAccessStatus("microphone"),
    accessibility: systemPreferences.isTrustedAccessibilityClient(false) ? "granted" : "denied",
  };
});

ipcMain.handle("open-setup-docs", async (event) => {
  assertTrustedSender(event);
  await shell.openExternal("https://github.com/stephenyu-tw/Stypeless/blob/main/README.md#100-local-0-api-cost");
  return { ok: true };
});

ipcMain.on("dictation-status", (event, status) => {
  try {
    assertTrustedSender(event);
  } catch {
    return;
  }
  dictationStatus = normalizeDictationStatus(status);
  refreshTray();
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  hud?.webContents.send("teardown-capture");
  macHelper.stop().catch(() => undefined);
  if (asrChild) asrChild.kill();
});
app.on("activate", () => {
  if (!hud) createHud();
  createSettings();
  refreshNativePttIfTrusted().catch(() => undefined);
});
app.on("browser-window-focus", () => {
  refreshNativePttIfTrusted().catch(() => undefined);
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
