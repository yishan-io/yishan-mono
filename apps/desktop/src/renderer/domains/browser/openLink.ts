import { getPreference } from "@renderer/domains/preferences";
import { workspaceStore } from "@renderer/domains/workspace";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { linkPreference } from "./queries/linkPreference";
import { browserSessionStore } from "./state/browserSessionStore";

type OpenBrowserInput = {
  /** Defaults to the active workspace. */
  workspaceId?: string;
  /** Blank when omitted. */
  url?: string;
  /** Show the workspace's page that already has this URL, when there is one (default true). */
  reuseExisting?: boolean;
};

type OpenLinkResult = { opened: true } | { opened: false; reason: string };

/**
 * Opens a page in a browser tab of the workspace and selects it. Returns the
 * tab's key (for placing it), or undefined when there is no workspace to open
 * it in.
 */
export function openBrowser(input: OpenBrowserInput): string | undefined {
  const workspaceId = input.workspaceId ?? (workspaceStore.getState().activeWorkspaceId || undefined);
  if (!workspaceId) return undefined;
  return browserSessionStore.getState().open({ workspaceId, url: input.url ?? "", reuseExisting: input.reuseExisting });
}

/** Opens a link in a browser tab or in the OS browser, as the user prefers. Only http(s) links open in a tab. */
export async function openLink({ url }: { url: string }): Promise<OpenLinkResult> {
  // A link still opens, as by default, when the setting cannot be read.
  const { target } = await getPreference(linkPreference).catch(() => linkPreference.parse(undefined));
  if (target === "built-in" && /^https?:/i.test(url) && URL.canParse(url) && openBrowser({ url }))
    return { opened: true };

  try {
    const result = await getDesktopHostBridge().apps.openUrl({ url });
    return result.opened ? { opened: true } : { opened: false, reason: result.reason };
  } catch {
    return { opened: false, reason: "open-failed" };
  }
}
