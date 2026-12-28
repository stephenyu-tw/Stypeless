const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("stypeless", {
  getConfig: () => ipcRenderer.invoke("get-config"),
  saveConfig: (patch) => ipcRenderer.invoke("save-config", patch),
  commitText: (text) => ipcRenderer.invoke("commit-text", text),
  detectActiveApp: () => ipcRenderer.invoke("detect-active-app"),
  getHealth: () => ipcRenderer.invoke("get-health"),
  getPermissions: () => ipcRenderer.invoke("get-permissions"),
  openSetupDocs: () => ipcRenderer.invoke("open-setup-docs"),
  onToggle: (handler) => ipcRenderer.on("toggle-dictation", handler),
  onPtt: (handler) => ipcRenderer.on("ptt-dictation", handler),
  onConfig: (handler) => ipcRenderer.on("config-updated", (_event, config) => handler(config)),
});

contextBridge.exposeInMainWorld("voxforge", {
  getConfig: () => ipcRenderer.invoke("get-config"),
  commitText: (text) => ipcRenderer.invoke("commit-text", text),
  detectActiveApp: () => ipcRenderer.invoke("detect-active-app"),
  onToggle: (handler) => ipcRenderer.on("toggle-dictation", handler),
});
