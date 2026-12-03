import { saveFile } from "../../mutations/entryMutations";
import { fileSessionStore } from "../../state/fileSessionStore";

/** Saves the editor's content and marks the session saved. */
export async function saveSession(key: string, content: string): Promise<void> {
  const session = fileSessionStore.getState().sessions[key];
  if (!session) return;
  try {
    await saveFile(session.workspaceId, session.path, content);
    fileSessionStore.getState().setContent(key, content);
    fileSessionStore.getState().markSaved(key);
  } catch (error) {
    console.error("Failed to save workspace file", error);
  }
}
