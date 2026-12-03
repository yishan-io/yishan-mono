import type { NotificationTone } from "@renderer/ui/notification/notificationTone";
import type { WorkspaceAgentStatus, WorkspaceUnreadTone } from "../state/workspaceStatusStore";

/** The tone that shows what a workspace's agents need; waiting for input comes before unread results. */
export function workspaceTone(status: WorkspaceAgentStatus, unread?: WorkspaceUnreadTone): NotificationTone {
  if (status === "waiting_input") return "waiting_input";
  if (unread === "error") return "failed";
  if (unread === "success") return "done";
  return "none";
}
