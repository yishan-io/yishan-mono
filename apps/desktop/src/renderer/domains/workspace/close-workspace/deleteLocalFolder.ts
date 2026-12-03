import { daemonClient } from "@renderer/transport/daemon";
import { removeWorkspace } from "../queries/workspaceCache";
import { selectAfterClose } from "./selectAfterClose";

/** Deletes one local folder workspace on the daemon, then removes it from the list. */
export async function deleteLocalFolder(id: string): Promise<void> {
  await daemonClient.call("workspace.deleteLocalFolder", { id });
  selectAfterClose(id);
  removeWorkspace(id);
}
