import { Redirect } from "expo-router";

import { useConnectionStore } from "@/state/connectionStore";
import AutomationListView from "@/views/automations/AutomationListView";

/** The automations of the chosen computer, over home. */
export default function AutomationsScreen() {
  const nodeId = useConnectionStore((state) => state.selectedNodeId);
  return nodeId ? <AutomationListView nodeId={nodeId} /> : <Redirect href="/" />;
}
