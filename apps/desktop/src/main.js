const { app, BrowserWindow, clipboard, globalShortcut, ipcMain, screen } = require("electron");
const path = require("node:path");
const { execFile } = require("node:child_process");

let hud;
let studioUrl = process.env.VOXFORGE_STUDIO_URL || "http://127.0.0.1:3000";

function createHud() {
  const display = screen.getPrimaryDisplay().workArea;
  hud = new BrowserWindow({
    width: 420,
    height: 220,
    x: Math.round(display.x + display.width / 2 - 210),
    y: display.y + 48,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  hud.loadFile(path.join(__dirname, "hud.html"));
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

app.whenReady().then(() => {
  createHud();
  const registered = globalShortcut.register("CommandOrControl+Shift+Space", () => {
    hud?.webContents.send("toggle-dictation");
    hud?.showInactive();
  });
  if (!registered) {
    console.error("Failed to register CommandOrControl+Shift+Space");
  }
});

ipcMain.handle("get-config", () => ({ studioUrl, hotkey: "Ctrl/Cmd+Shift+Space" }));

ipcMain.handle("commit-text", async (_event, text) => {
  clipboard.writeText(String(text ?? ""));
  pasteClipboard();
  return { ok: true };
});

ipcMain.handle("detect-active-app", async () => {
  if (process.platform === "linux") {
    return await new Promise((resolve) => {
      execFile("xdotool", ["getactivewindow", "getwindowname"], (error, stdout) => {
        resolve(error ? "Unknown app" : stdout.trim());
      });
    });
  }
  return "Active app";
});

app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
