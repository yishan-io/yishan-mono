import type { RightPanel } from "@renderer/app/contracts/rightPanels";
import { LuListTodo } from "react-icons/lu";
import { WorkspaceTasksView } from "./features/workspace-tasks/WorkspaceTasksView";

/** The workspace's local tasks. */
export const tasksRightPanel: RightPanel = {
  id: "tasks",
  labelKey: "localTask.title",
  icon: LuListTodo,
  shortcutId: "activate-tasks-pane",
  render: ({ workspaceId }) => <WorkspaceTasksView workspaceId={workspaceId} />,
};
