import { networkInterfaces } from "node:os";

/** This machine's own IP addresses, without the loopback ones. */
export function ownAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((entries) => entries ?? [])
    .filter((entry) => !entry.internal)
    .map((entry) => entry.address.toLowerCase());
}

/**
 * Whether a page is a local development page, the only kind agents may run
 * scripts on, click and type into: loopback and `*.localhost` hosts, `*.local`
 * hosts, this machine's own addresses, and Yishan's local files.
 */
export function isDevAddress(url: string, ownAddresses: readonly string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol === "yishan-file:") return true;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::1" ||
    /^127(\.\d{1,3}){3}$/.test(host) ||
    ownAddresses.includes(host)
  );
}

/** The error for an action on any other page. */
export function notDevAddressError(url: string): Error {
  const allowed = "localhost, 127.0.0.1, *.localhost, *.local, this machine's addresses";
  return new Error(
    `Agents may run scripts, click and type only on local development pages (${allowed}); this page is ${url || "blank"}`,
  );
}
