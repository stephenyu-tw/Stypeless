const STATUS_LABELS = {
  idle: "Idle",
  listening: "Listening",
  polishing: "Polishing",
};

function normalizeDictationStatus(value) {
  const status = String(value || "idle").toLowerCase();
  if (status === "listening" || status === "polishing") return status;
  return "idle";
}

function statusLabel(status) {
  return STATUS_LABELS[normalizeDictationStatus(status)];
}

function buildTrayMenuTemplate({ status = "idle", launchAtLogin = false, handlers = {} } = {}) {
  const current = normalizeDictationStatus(status);
  return [
    { id: "status", label: `Stypeless · ${statusLabel(current)}`, enabled: false },
    { type: "separator" },
    { id: "settings", label: "Settings", click: handlers.openSettings },
    {
      id: "launch-at-login",
      label: "Launch at Login",
      type: "checkbox",
      checked: Boolean(launchAtLogin),
      click: handlers.toggleLaunchAtLogin,
    },
    { type: "separator" },
    { id: "quit", label: "Quit Stypeless", click: handlers.quit },
  ];
}

function loginItemSettings(openAtLogin) {
  return {
    openAtLogin: Boolean(openAtLogin),
    openAsHidden: true,
  };
}

function readLaunchAtLogin(settings = {}) {
  return Boolean(settings.openAtLogin || settings.wasOpenedAtLogin);
}

module.exports = {
  STATUS_LABELS,
  normalizeDictationStatus,
  statusLabel,
  buildTrayMenuTemplate,
  loginItemSettings,
  readLaunchAtLogin,
};
