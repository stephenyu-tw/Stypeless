function shouldFallbackToOsascript({ helperReady = false, native = null } = {}) {
  if (!helperReady) return true;
  if (!native) return true;
  if (native.ok) return false;
  const error = String(native.error || "");
  if (error === "helper_timeout" || error === "helper_exited" || error === "helper_crash") return false;
  return true;
}

function pasteFailureNotice(native = {}) {
  const error = String(native.error || "paste_failed");
  if (error === "helper_timeout" || error === "helper_exited" || error === "helper_crash") {
    return {
      ok: false,
      error,
      clipboardPreserved: true,
      hint: "Copied to clipboard — press Cmd+V to paste",
    };
  }
  return { ok: false, error };
}

module.exports = {
  shouldFallbackToOsascript,
  pasteFailureNotice,
};
