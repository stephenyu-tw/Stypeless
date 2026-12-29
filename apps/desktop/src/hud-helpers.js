(function (root) {
  function isCjkChar(ch) {
    if (!ch) return false;
    const code = ch.charCodeAt(0);
    return (
      (code >= 0x3000 && code <= 0x30ff) ||
      (code >= 0x3400 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    );
  }

  function joinTranscriptSegments(left, right) {
    const a = String(left || "");
    const b = String(right || "");
    if (!a) return b;
    if (!b) return a;
    if (/\s$/.test(a) || /^\s/.test(b)) return `${a}${b}`;
    if (isCjkChar(a[a.length - 1]) && isCjkChar(b[0])) return `${a}${b}`;
    return `${a} ${b}`;
  }

  const api = { isCjkChar, joinTranscriptSegments };
  root.StypelessHud = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
