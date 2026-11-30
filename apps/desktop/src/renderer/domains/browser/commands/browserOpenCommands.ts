import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { browserSessionStore } from "../state/browserSessionStore";

export type OpenBrowserInput = {
  /** Defaults to the active workspace. */
  workspaceId?: string;
  /** Blank when omitted. */
  url?: string;
  /** Show the workspace's page that already has this URL, when there is one (default true). */
  reuseExisting?: boolean;
};

/**
 * Opens a page in a browser tab of the workspace and selects it. Returns the
 * tab's key (for placing it), or undefined when there is no workspace to open
 * it in.
 */
export function openBrowser(input: OpenBrowserInput): string | undefined {
  const workspaceId = input.workspaceId ?? (workspaceSelectionStore.getState().activeWorkspaceId || undefined);
  if (!workspaceId) return undefined;
  return browserSessionStore.getState().open({ workspaceId, url: input.url ?? "", reuseExisting: input.reuseExisting });
}
