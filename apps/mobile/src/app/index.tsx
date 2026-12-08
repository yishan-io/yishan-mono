import { ActivityIndicator } from "react-native";

import { useAuthStore } from "@/state/authStore";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import NodePickerView from "@/views/NodePickerView";
import NodeView from "@/views/NodeView";
import ScreenContainer from "@/views/ScreenContainer";
import SignInView from "@/views/SignInView";

/** Home: sign-in, sign-in-again, the computer picker, or the chosen computer. */
export default function HomeScreen() {
  const status = useAuthStore((state) => state.status);
  const selectedNodeId = useConnectionStore((state) => state.selectedNodeId);
  const tokens = useThemeTokens();

  if (status === "loading") {
    return (
      <ScreenContainer>
        <ActivityIndicator color={tokens.colors.primary} />
      </ScreenContainer>
    );
  }
  if (status === "signedIn") {
    return selectedNodeId ? <NodeView nodeId={selectedNodeId} /> : <NodePickerView />;
  }
  return <SignInView isExpired={status === "expired"} />;
}
