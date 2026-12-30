const { spawn, execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");

function helperCandidates() {
  return [
    path.join(process.resourcesPath || "", "native", "stypeless-mac-helper"),
    path.join(__dirname, "..", "native", "macos", "dist", "stypeless-mac-helper"),
  ];
}

function resolveHelperPath() {
  return helperCandidates().find((candidate) => candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile());
}

function createMacHelperClient({
  spawnFn = spawn,
  platform = process.platform,
  startTimeoutMs = 2500,
  autoRestart = true,
  maxRestartDelayMs = 8000,
  binaryPath,
} = {}) {
  let child = null;
  let nextId = 1;
  let ready = false;
  let starting = null;
  let stopping = false;
  let restartAttempt = 0;
  let restartTimer = null;
  const pending = new Map();
  const listeners = new Map();

  function emit(event, payload) {
    for (const handler of listeners.get(event) || []) {
      try {
        handler(payload);
      } catch {
        // listener errors must not kill the helper client
      }
    }
  }

  function on(event, handler) {
    const list = listeners.get(event) || [];
    list.push(handler);
    listeners.set(event, list);
    return () => {
      listeners.set(
        event,
        (listeners.get(event) || []).filter((item) => item !== handler),
      );
    };
  }

  function helperBinary() {
    return binaryPath || resolveHelperPath();
  }

  function available() {
    return platform === "darwin" && Boolean(helperBinary());
  }

  function isReady() {
    return Boolean(child && ready);
  }

  function rejectAll(error) {
    for (const [, waiter] of pending) waiter.reject(error);
    pending.clear();
  }

  function handleLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (!message || typeof message !== "object") return;
    if (message.event === "ready") {
      ready = true;
      restartAttempt = 0;
      emit("ready", message);
      return;
    }
    if (message.event) {
      emit(message.event, message);
      return;
    }
    if (message.id != null && pending.has(message.id)) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      waiter.resolve(message);
    }
  }

  function killChild(target) {
    if (!target) return;
    try {
      target.kill();
    } catch {
      // already exited
    }
  }

  function scheduleRestart() {
    if (!autoRestart || stopping || restartTimer) return;
    const delay = Math.min(maxRestartDelayMs, 250 * 2 ** restartAttempt);
    restartAttempt += 1;
    restartTimer = setTimeout(() => {
      restartTimer = null;
      start()
        .then((result) => {
          if (result?.ok) emit("restarted", result);
        })
        .catch(() => undefined);
    }, delay);
  }

  function attachChild(nextChild) {
    const current = nextChild;
    child = current;
    ready = false;
    const rl = readline.createInterface({ input: current.stdout });
    rl.on("line", handleLine);
    current.stdin?.on("error", () => {
      if (child !== current) return;
      rejectAll(new Error("helper_exited"));
    });
    current.on("exit", () => {
      if (child !== current) return;
      ready = false;
      child = null;
      rejectAll(new Error("helper_exited"));
      emit("exit");
      scheduleRestart();
    });
    current.on("error", (error) => {
      if (child !== current) return;
      ready = false;
      emit("error", error);
    });
    return current;
  }

  async function start() {
    if (platform !== "darwin") return { ok: false, error: "not_darwin" };
    if (child && ready) return { ok: true, reused: true };
    if (starting) return starting;
    const binary = helperBinary();
    if (!binary) return { ok: false, error: "helper_missing" };
    stopping = false;
    starting = new Promise((resolve) => {
      const spawned = attachChild(spawnFn(binary, ["serve"], { stdio: ["pipe", "pipe", "pipe"] }));
      const timer = setTimeout(() => {
        if (child === spawned && !ready) {
          killChild(spawned);
          resolve({ ok: false, error: "helper_start_timeout" });
        }
      }, startTimeoutMs);
      const onReady = () => {
        clearTimeout(timer);
        resolve({ ok: true });
      };
      const off = on("ready", () => {
        off();
        onReady();
      });
      spawned.on("error", (error) => {
        if (child !== spawned) return;
        clearTimeout(timer);
        resolve({ ok: false, error: error.message });
      });
    }).finally(() => {
      starting = null;
    });
    return starting;
  }

  function request(cmd, extra = {}, timeoutMs = 1500) {
    if (!child || !child.stdin || !child.stdin.writable) {
      return Promise.resolve({ ok: false, error: "helper_unavailable" });
    }
    const id = nextId;
    nextId += 1;
    const target = child;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve({ ok: false, error: "helper_timeout" });
      }, timeoutMs);
      pending.set(id, {
        resolve: (message) => {
          clearTimeout(timer);
          resolve(message);
        },
        reject: (error) => {
          clearTimeout(timer);
          resolve({ ok: false, error: error.message || "helper_exited" });
        },
      });
      try {
        target.stdin.write(`${JSON.stringify({ id, cmd, ...extra })}\n`);
      } catch {
        clearTimeout(timer);
        pending.delete(id);
        resolve({ ok: false, error: "helper_exited" });
      }
    });
  }

  async function stop() {
    stopping = true;
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (!child) return;
    const current = child;
    try {
      await request("quit", {}, 400);
    } catch {
      // helper may already be gone
    }
    killChild(current);
    if (child === current) {
      child = null;
      ready = false;
    }
  }

  return {
    available,
    isReady,
    start,
    stop,
    request,
    on,
    resolveHelperPath,
  };
}

function osascriptPaste() {
  return new Promise((resolve) => {
    execFile("osascript", ["-e", 'tell application "System Events" to keystroke "v" using command down'], (error, _stdout, stderr) => {
      resolve(error ? { ok: false, error: stderr || error.message, via: "osascript" } : { ok: true, via: "osascript" });
    });
  });
}

function osascriptFrontApp() {
  return new Promise((resolve) => {
    execFile("osascript", ["-e", 'tell application "System Events" to get name of first application process whose frontmost is true'], (error, stdout) => {
      resolve({
        appName: error ? "Active app" : stdout.trim() || "Active app",
        bundleId: "",
        windowTitle: "",
        role: "",
        subrole: "",
        selectedText: "",
        trusted: false,
        source: "osascript",
      });
    });
  });
}

module.exports = {
  helperCandidates,
  resolveHelperPath,
  createMacHelperClient,
  osascriptPaste,
  osascriptFrontApp,
};
