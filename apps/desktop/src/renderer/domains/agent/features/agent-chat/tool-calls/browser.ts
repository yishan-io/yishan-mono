import type { BrowserAction, BrowserBadge } from "@renderer/ui/agent/tool-cards/BrowserToolCard";
import type { ResultDisplay } from "../../../chat/transcript/types";
import { argumentEntries, truncate } from "./mcp";

/** A browser_* call as its card shows it. */
export type BrowserCall = {
  action: BrowserAction;
  /** What the call acted on: a URL, an element, a selector, a script. */
  target: string;
  badges: BrowserBadge[];
  entries: [string, string][];
};

type Args = Readonly<Record<string, unknown>>;

const ACTIONS: Readonly<Record<string, BrowserAction>> = {
  browser_list: "listTabs",
  browser_open: "open",
  browser_reload: "reload",
  browser_console: "console",
  browser_network: "network",
  browser_snapshot: "snapshot",
  browser_screenshot: "screenshot",
  browser_eval: "eval",
  browser_click: "click",
  browser_type: "type",
};

/** Describes a browser_* call from its arguments and its result's details. */
export function parseBrowserCall(toolName: string, args: Args, result: ResultDisplay | null): BrowserCall {
  const details: Args = (!result?.isError && result?.details) || {};
  const action = toolName === "browser_network" && text(args.requestId) ? "responseBody" : ACTIONS[toolName];
  const { target, badges } = describe(action ?? "listTabs", args, details);
  return { action: action ?? "listTabs", target, badges, entries: argumentEntries(args) };
}

function describe(action: BrowserAction, args: Args, details: Args): Omit<BrowserCall, "action" | "entries"> {
  switch (action) {
    case "listTabs":
      return { target: "", badges: counted("tabs", details.tabs, "info.main") };
    case "open":
    case "reload":
      return { target: text(args.url) || text(details.url) || text(details.title), badges: loadBadges(details) };
    case "click":
      return { target: ref(args.ref), badges: loadBadges(details) };
    case "type": {
      const typed = text(args.text) ? `"${truncate(text(args.text))}"` : "";
      const badges = args.submit === true ? [{ key: "submit", color: "text.secondary" }] : [];
      return {
        target: [typed, ref(args.ref)].filter(Boolean).join(" → "),
        badges: [...badges, ...loadBadges(details)],
      };
    }
    case "console": {
      const levels = Array.isArray(args.levels) ? args.levels.filter((level) => typeof level === "string") : [];
      return { target: levels.join(", "), badges: counted("entries", details.entries, "info.main") };
    }
    case "network": {
      const scope = args.failedOnly === false ? "allRequests" : "failedRequestsOnly";
      return {
        target: text(args.urlContains),
        badges: [{ key: scope, color: "text.secondary" }, ...counted("requests", details.requests, "info.main")],
      };
    }
    case "responseBody":
      return { target: text(args.requestId), badges: truncatedBadge(details) };
    case "snapshot":
      return { target: text(args.selector) || text(details.url), badges: truncatedBadge(details) };
    case "screenshot": {
      const badges: BrowserBadge[] = args.fullPage === true ? [{ key: "fullPage", color: "text.secondary" }] : [];
      if (typeof details.width === "number" && typeof details.height === "number") {
        badges.push({ text: `${details.width}×${details.height}`, color: "text.secondary" });
      }
      return { target: text(args.selector), badges };
    }
    case "eval":
      return {
        target: truncate(text(args.expression)),
        badges: text(details.type) ? [{ text: text(details.type), color: "text.secondary" }] : [],
      };
  }
}

/** How a load went: it failed, it was still loading, the errors it logged. */
function loadBadges(details: Args): BrowserBadge[] {
  const badges: BrowserBadge[] = [];
  if (text(details.loadError)) badges.push({ key: "loadFailed", color: "error.main" });
  if (details.loading === true) badges.push({ key: "stillLoading", color: "warning.main" });
  if (positive(details.consoleErrors)) {
    badges.push({ key: "consoleErrors", count: details.consoleErrors as number, color: "error.main" });
  }
  if (positive(details.failedRequests)) {
    badges.push({ key: "failedRequests", count: details.failedRequests as number, color: "warning.main" });
  }
  return badges;
}

function counted(key: string, list: unknown, color: string): BrowserBadge[] {
  return Array.isArray(list) ? [{ key, count: list.length, color }] : [];
}

function truncatedBadge(details: Args): BrowserBadge[] {
  return details.truncated === true ? [{ key: "truncated", color: "warning.main" }] : [];
}

function ref(value: unknown): string {
  return typeof value === "number" ? `ref=${value}` : "";
}

function positive(value: unknown): boolean {
  return typeof value === "number" && value > 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
