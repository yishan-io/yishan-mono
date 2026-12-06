import type { BrowserSession } from "../state/browserSessionStore";

type Sessions = Record<string, BrowserSession>;

/** The workspace's tabs, the one shown last first, then the newest. */
export function tabsOf(sessions: Sessions, lastShownAt: Record<string, number>, workspaceId: string): BrowserSession[] {
  const tabs = Object.values(sessions).filter((session) => session.workspaceId === workspaceId);
  const order = new Map(tabs.map((tab, index) => [tab.id, index]));
  const shownAt = (tab: BrowserSession) => lastShownAt[tab.id] ?? Number.NEGATIVE_INFINITY;
  return [...tabs].sort((a, b) => shownAt(b) - shownAt(a) || (order.get(b.id) ?? 0) - (order.get(a.id) ?? 0));
}

/**
 * The tab a request is for: the named one, which must belong to the
 * workspace, else the workspace's tab shown last. Throws when there is none.
 */
export function pickTab(
  sessions: Sessions,
  lastShownAt: Record<string, number>,
  workspaceId: string,
  tabId?: string,
): BrowserSession {
  if (tabId) {
    const named = sessions[tabId];
    if (!named || named.workspaceId !== workspaceId) throw new Error(`No browser tab ${tabId} in this workspace`);
    return named;
  }
  const [last] = tabsOf(sessions, lastShownAt, workspaceId);
  if (!last) throw new Error("No browser tab is open in this workspace; open a page first");
  return last;
}

/**
 * Where to open `url`: the named tab; else a tab already at that address
 * (it reloads); else a blank tab; else undefined for a new tab.
 */
export function pickOpenTab(
  sessions: Sessions,
  lastShownAt: Record<string, number>,
  workspaceId: string,
  url: string,
  tabId?: string,
): BrowserSession | undefined {
  if (tabId) return pickTab(sessions, lastShownAt, workspaceId, tabId);
  const tabs = tabsOf(sessions, lastShownAt, workspaceId);
  return tabs.find((tab) => sameAddress(tab.url, url)) ?? tabs.find((tab) => !tab.url);
}

/** The same page address, ignoring a trailing slash and the fragment. */
export function sameAddress(a: string, b: string): boolean {
  const key = (url: string) => url.split("#")[0]?.replace(/\/+$/, "") ?? "";
  return a !== "" && key(a) === key(b);
}

/** A full URL for what an agent asked for: local hosts default to http, others to https. */
export function agentUrl(raw: unknown): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text || /\s/.test(text)) throw new Error("A URL without spaces is required");
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(text) && !/^[^/:]+:\d+(\/|$)/.test(text)) return text;
  const host = text.split(/[/:?#]/)[0] ?? "";
  const isLocal =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    /^127\./.test(host) ||
    text.startsWith("[::1]") ||
    host === "0.0.0.0";
  return `${isLocal ? "http" : "https"}://${text}`;
}
