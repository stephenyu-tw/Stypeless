function parseAccelerator(accelerator) {
  const parts = String(accelerator || "")
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  const modifiers = { command: false, control: false, alt: false, shift: false };
  let key = "";
  for (const part of parts) {
    const token = part.toLowerCase();
    if (token === "command" || token === "cmd" || token === "meta" || token === "super") modifiers.command = true;
    else if (token === "commandorcontrol" || token === "cmdorctrl") {
      modifiers.command = process.platform === "darwin";
      modifiers.control = process.platform !== "darwin";
    } else if (token === "control" || token === "ctrl") modifiers.control = true;
    else if (token === "alt" || token === "option") modifiers.alt = true;
    else if (token === "shift") modifiers.shift = true;
    else key = part;
  }
  return { modifiers, key, accelerator: String(accelerator || "") };
}

function pttAction({ phase, listening, session }) {
  if (session === "starting" || session === "stopping") return "ignore";
  if (phase === "down") return listening ? "ignore" : "start";
  if (phase === "up") return listening || session === "listening" ? "stop" : "ignore";
  return "ignore";
}

function shouldUseNativePtt({ platform, helperReady }) {
  return platform === "darwin" && Boolean(helperReady);
}

module.exports = {
  parseAccelerator,
  pttAction,
  shouldUseNativePtt,
};
