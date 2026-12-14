const DOMAIN = /^[a-z0-9_-]+(\.[a-z0-9_-]+)*$/;
const WILDCARD = "*.";

/**
 * Turns what the user typed or pasted (a domain, `*.domain`, an IP address or a link) into an entry of the allowed
 * domains, in the form the daemon compares. Null when it names no domain.
 */
export function toDomainEntry(input: string): string | null {
  const text = input.trim();
  const isWildcard = text.startsWith(WILDCARD);
  const host = toHost(isWildcard ? text.slice(WILDCARD.length) : text);
  if (!host) return null;
  return isWildcard ? `${WILDCARD}${host}` : host;
}

function toHost(text: string): string | null {
  const isBareIPv6 = /^[0-9a-f:.]+$/i.test(text) && text.split(":").length > 2;
  const link = text.includes("://") ? text : `http://${isBareIPv6 ? `[${text}]` : text}`;
  if (!URL.canParse(link)) return null;
  const { hostname } = new URL(link); // lower case, and other alphabets as Punycode
  if (hostname.startsWith("[")) return hostname.slice(1, -1);
  const host = hostname.replace(/\.$/, "");
  return DOMAIN.test(host) ? host : null;
}
