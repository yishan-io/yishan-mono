import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { saveFile } from "../../mutations/entryMutations";
import { fileSessionStore } from "../../state/fileSessionStore";

/** Saves the editor's content. Edits made while it is written stay, and stay unsaved. */
export async function saveSession(key: string, content: string): Promise<void> {
  const session = fileSessionStore.getState().sessions[key];
  if (!session) return;
  // The editor may not have reported its latest edit yet.
  fileSessionStore.getState().setContent(key, content);
  try {
    await saveFile(session.workspaceId, session.path, content);
    fileSessionStore.getState().markSaved(key, content);
  } catch (error) {
    showToast({
      severity: "error",
      title: i18n.t("files.preview.saveFailed", { path: session.path }),
      message: getErrorMessage(error),
    });
  }
}
