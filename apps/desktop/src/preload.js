const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("voxforge", {
  getConfig: () => ipcRenderer.invoke("get-config"),
  commitText: (text) => ipcRenderer.invoke("commit-text", text),
  detectActiveApp: () => ipcRenderer.invoke("detect-active-app"),
  onToggle: (handler) => ipcRenderer.on("toggle-dictation", handler),
});
