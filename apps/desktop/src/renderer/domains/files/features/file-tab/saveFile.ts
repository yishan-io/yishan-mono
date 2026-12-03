import { daemonClient } from "@renderer/transport/daemon";
import { fileSessionStore } from "../../state/fileSessionStore";

/** Writes the editor's content to disk and marks the session saved. */
export async function saveFile(key: string, content: string): Promise<void> {
  const session = fileSessionStore.getState().sessions[key];
  if (!session) return;
  try {
    await daemonClient.call("file.write", { workspaceId: session.workspaceId, path: session.path, content });
    fileSessionStore.getState().setContent(key, content);
    fileSessionStore.getState().markSaved(key);
  } catch (error) {
    console.error("Failed to save workspace file", error);
  }
}
