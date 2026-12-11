import { Redirect, useLocalSearchParams } from "expo-router";

import { useConnectionStore } from "@/state/connectionStore";
import TaskDetailView from "@/views/tasks/TaskDetailView";

/** One task of the chosen computer, over the task list. */
export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const nodeId = useConnectionStore((state) => state.selectedNodeId);
  return nodeId && id ? <TaskDetailView nodeId={nodeId} taskId={id} /> : <Redirect href="/" />;
}
