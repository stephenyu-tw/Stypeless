import { lookup } from "node:dns/promises";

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
  if (url.username || url.password) {
    throw new Error("Endpoint URLs must not include credentials");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".internal") || host.endsWith(".localhost")) {
    throw new Error("That host is not allowed");
  }
  if (isBlockedAddress(host)) {
    throw new Error("Link-local and metadata addresses are not allowed");
  }
  const local = isLocalHost(host);
  if (local && !options.allowLocal) {
    throw new Error("Local endpoints require local routing to be enabled");
  }
  if (!local && url.protocol !== "https:") {
    throw new Error("Cloud endpoints must use https");
  }
  return url;
}

export async function assertResolvedEndpoint(raw: string, options: { allowLocal: boolean }): Promise<URL> {
  const url = assertSafeEndpoint(raw, options);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (isIpAddress(host)) {
    assertAddressAllowed(host, options.allowLocal);
    return url;
  }
  const records = await lookup(host, { all: true, verbatim: true });
  if (!records.length) throw new Error("Endpoint host could not be resolved");
  for (const record of records) {
    assertAddressAllowed(record.address, options.allowLocal);
  }
  return url;
}

export function assertAddressAllowed(address: string, allowLocal: boolean): void {
  const normalized = address.toLowerCase().replace(/^::ffff:/, "");
  if (isBlockedAddress(normalized) || isBlockedAddress(address)) {
    throw new Error("Link-local and metadata addresses are not allowed");
  }
  if (isLocalHost(normalized) || isLocalHost(address)) {
    if (!allowLocal) throw new Error("Resolved address is local and local routing is disabled");
  }
}

function isLocalHost(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || isPrivateIp(host) || isUniqueLocalIpv6(host);
}

function isBlockedAddress(host: string): boolean {
  return (
    host.startsWith("169.254.") ||
    host === "0.0.0.0" ||
    host === "::" ||
    host.startsWith("fe80:") ||
    host.startsWith("ff00:")
  );
}

function isPrivateIp(host: string): boolean {
  return (
    host.startsWith("10.") ||
    host.startsWith("127.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  );
}

function isUniqueLocalIpv6(host: string): boolean {
  return host.startsWith("fc") || host.startsWith("fd");
}

function isIpAddress(host: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":");
}
