(function (root) {
  function pttAction({ phase, listening, session, held = false } = {}) {
    if (phase === "down") {
      if (session === "stopping") return "defer-start";
      if (session === "starting" || listening || session === "listening") return "ignore";
      return "start";
    }
    if (phase === "up") {
      if (session === "starting") return "defer-stop";
      if (listening || session === "listening") return "stop";
      return "ignore";
    }
    if (phase === "idle" && held && session === "idle" && !listening) return "start";
    return "ignore";
  }

  const api = { pttAction };
  root.StypelessPtt = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
