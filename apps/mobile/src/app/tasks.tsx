import { Redirect } from "expo-router";

import { useConnectionStore } from "@/state/connectionStore";
import TaskListView from "@/views/tasks/TaskListView";

/** The task list of the chosen computer, over home. */
export default function TasksScreen() {
  const nodeId = useConnectionStore((state) => state.selectedNodeId);
  return nodeId ? <TaskListView nodeId={nodeId} /> : <Redirect href="/" />;
}
