import { openWorkspaceFile } from "@renderer/domains/files";
import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { resolveChatFilePath } from "./resolveChatFilePath";

/** Notifies the user when a chat is not associated with an open workspace. */
export function notifyChatFileWorkspaceUnavailable(): void {
  showToast({
    severity: "error",
    title: i18n.t("agentChat.openFile.unable"),
    message: i18n.t("agentChat.openFile.noWorkspace"),
  });
}

/**
 * Opens one file referenced from chat, resolving it to a real workspace file first.
 *
 * When the referenced path does not exist (agents sometimes emit unreal paths),
 * a best-effort search is attempted; if no unique real file is found the user is
 * notified instead of opening a tab with mock content. Returns the opened
 * file's tab id, or null when nothing was opened.
 */
export async function openChatFileTab(input: { workspaceId: string; relativePath: string }): Promise<string | null> {
  const resolved = await resolveChatFilePath({ workspaceId: input.workspaceId, relativePath: input.relativePath });
  if (resolved.status === "unavailable") {
    showToast({
      severity: "error",
      title: i18n.t("agentChat.openFile.unable"),
      message: i18n.t("agentChat.openFile.loadFailed", { path: input.relativePath }),
    });
    return null;
  }

  if (resolved.status === "not-found") {
    showToast({
      severity: "error",
      title: i18n.t("agentChat.openFile.notFound"),
      message: i18n.t("agentChat.openFile.notInWorkspace", { path: input.relativePath }),
    });
    return null;
  }

  return openWorkspaceFile({ workspaceId: input.workspaceId, path: resolved.path, content: resolved.content });
}
