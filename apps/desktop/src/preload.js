const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel, handler) {
  const wrapped = (_event, payload) => handler(payload);
  ipcRenderer.on(channel, wrapped);
  return () => ipcRenderer.removeListener(channel, wrapped);
}

contextBridge.exposeInMainWorld("stypeless", {
  getConfig: () => ipcRenderer.invoke("get-config"),
  saveConfig: (patch) => ipcRenderer.invoke("save-config", patch),
  commitText: (text) => ipcRenderer.invoke("commit-text", text),
  detectActiveApp: () => ipcRenderer.invoke("detect-active-app"),
  mapActiveProfile: (context) => ipcRenderer.invoke("map-active-profile", context),
  getHealth: () => ipcRenderer.invoke("get-health"),
  getWarmup: () => ipcRenderer.invoke("get-warmup"),
  warmup: () => ipcRenderer.invoke("warmup-models"),
  transcribe: (payload) => ipcRenderer.invoke("transcribe-audio", payload),
  dictate: (payload) => ipcRenderer.invoke("dictate-text", payload),
  getPermissions: () => ipcRenderer.invoke("get-permissions"),
  openSetupDocs: () => ipcRenderer.invoke("open-setup-docs"),
  reportStatus: (status) => ipcRenderer.send("dictation-status", status),
  onToggle: (handler) => subscribe("toggle-dictation", handler),
  onPtt: (handler) => subscribe("ptt-dictation", handler),
  onPttDown: (handler) => subscribe("ptt-down", handler),
  onPttUp: (handler) => subscribe("ptt-up", handler),
  onTeardown: (handler) => subscribe("teardown-capture", handler),
  onConfig: (handler) => subscribe("config-updated", handler),
  onWarmup: (handler) => subscribe("warmup-updated", handler),
});
