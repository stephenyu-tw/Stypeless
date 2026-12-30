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

function createMacHelperClient({ spawnFn = spawn, platform = process.platform } = {}) {
  let child = null;
  let nextId = 1;
  let ready = false;
  let starting = null;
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

  function available() {
    return platform === "darwin" && Boolean(resolveHelperPath());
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
    if (message.event === "ready") {
      ready = true;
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

  async function start() {
    if (platform !== "darwin") return { ok: false, error: "not_darwin" };
    if (child && ready) return { ok: true, reused: true };
    if (starting) return starting;
    const binary = resolveHelperPath();
    if (!binary) return { ok: false, error: "helper_missing" };
    starting = new Promise((resolve) => {
      child = spawnFn(binary, ["serve"], { stdio: ["pipe", "pipe", "pipe"] });
      ready = false;
      const rl = readline.createInterface({ input: child.stdout });
      rl.on("line", handleLine);
      const timer = setTimeout(() => {
        if (!ready) resolve({ ok: false, error: "helper_start_timeout" });
      }, 2500);
      const onReady = () => {
        clearTimeout(timer);
        resolve({ ok: true });
      };
      const off = on("ready", () => {
        off();
        onReady();
      });
      child.on("exit", () => {
        ready = false;
        child = null;
        rejectAll(new Error("helper_exited"));
        emit("exit");
      });
      child.on("error", (error) => {
        ready = false;
        resolve({ ok: false, error: error.message });
      });
    }).finally(() => {
      starting = null;
    });
    return starting;
  }

  function request(cmd, extra = {}, timeoutMs = 1500) {
    if (!child || !child.stdin.writable) {
      return Promise.resolve({ ok: false, error: "helper_unavailable" });
    }
    const id = nextId;
    nextId += 1;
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
          resolve({ ok: false, error: error.message });
        },
      });
      child.stdin.write(`${JSON.stringify({ id, cmd, ...extra })}\n`);
    });
  }

  async function stop() {
    if (!child) return;
    try {
      await request("quit", {}, 400);
    } catch {
      // helper may already be gone
    }
    try {
      child.kill();
    } catch {
      // already exited
    }
    child = null;
    ready = false;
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
