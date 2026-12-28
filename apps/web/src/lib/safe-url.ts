const BLOCKED_HOSTS = new Set([
  "metadata.google.internal",
  "metadata",
  "169.254.169.254",
]);

export function assertSafeEndpoint(raw: string, options: { allowLocal: boolean }): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Endpoint URL is invalid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https endpoints are allowed");
  }
  const host = url.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".internal")) {
    throw new Error("That host is not allowed");
  }
  if (isBlockedIp(host)) {
    throw new Error("Link-local and metadata addresses are not allowed");
  }
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || isPrivateIp(host);
  if (local && !options.allowLocal) {
    throw new Error("Local endpoints require local routing to be enabled");
  }
  if (!local && url.protocol !== "https:" && host !== "localhost") {
    throw new Error("Cloud endpoints must use https");
  }
  return url;
}

function isBlockedIp(host: string): boolean {
  return host.startsWith("169.254.") || host === "0.0.0.0";
}

function isPrivateIp(host: string): boolean {
  return (
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  );
}
