import { Redirect, useLocalSearchParams } from "expo-router";

import { useConnectionStore } from "@/state/connectionStore";
import AutomationDetailView from "@/views/automations/AutomationDetailView";

/** One automation of the chosen computer, over the automation list. */
export default function AutomationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const nodeId = useConnectionStore((state) => state.selectedNodeId);
  return nodeId && id ? <AutomationDetailView nodeId={nodeId} automationId={id} /> : <Redirect href="/" />;
}
