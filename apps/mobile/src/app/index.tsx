import { ActivityIndicator } from "react-native";

import { useAuthStore } from "@/state/authStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ScreenContainer from "@/views/ScreenContainer";
import SignInView from "@/views/SignInView";
import SignedInView from "@/views/SignedInView";

/** Home: sign-in, sign-in-again, or the signed-in account. */
export default function HomeScreen() {
  const status = useAuthStore((state) => state.status);
  const tokens = useThemeTokens();

  if (status === "loading") {
    return (
      <ScreenContainer>
        <ActivityIndicator color={tokens.colors.primary} />
      </ScreenContainer>
    );
  }
  if (status === "signedIn") {
    return <SignedInView />;
  }
  return <SignInView isExpired={status === "expired"} />;
}
