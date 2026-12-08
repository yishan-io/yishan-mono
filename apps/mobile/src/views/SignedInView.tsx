import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getErrorMessage } from "@yishan-io/core";
import { useCallback } from "react";
import { ActivityIndicator, StyleSheet, Text } from "react-native";

import { signOut } from "@/auth/authActions";
import { ACCOUNT_QUERY_KEY, currentUserQueryOptions } from "@/auth/queries";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ActionButton from "@/views/ActionButton";
import ScreenContainer from "@/views/ScreenContainer";

/** Shows who is signed in, with sign-out. */
export default function SignedInView() {
  const tokens = useThemeTokens();
  const queryClient = useQueryClient();
  const currentUser = useQuery(currentUserQueryOptions);

  const handleSignOut = useCallback(async () => {
    await signOut();
    queryClient.removeQueries({ queryKey: ACCOUNT_QUERY_KEY });
  }, [queryClient]);

  const handleRetry = useCallback(() => {
    // fire-and-forget: the query state drives the screen.
    void currentUser.refetch();
  }, [currentUser]);

  const textStyle = { color: tokens.colors.textPrimary };
  const secondaryTextStyle = { color: tokens.colors.textSecondary };

  return (
    <ScreenContainer>
      <Text style={[styles.caption, secondaryTextStyle]}>Signed in as</Text>
      {currentUser.isPending ? <ActivityIndicator color={tokens.colors.primary} /> : null}
      {currentUser.data ? (
        <>
          <Text style={[styles.name, textStyle]}>{currentUser.data.name ?? currentUser.data.email}</Text>
          <Text style={[styles.caption, secondaryTextStyle]}>{currentUser.data.email}</Text>
        </>
      ) : null}
      {currentUser.isError ? (
        <>
          <Text style={[styles.caption, secondaryTextStyle]}>{getErrorMessage(currentUser.error)}</Text>
          <ActionButton label="Try again" onPress={handleRetry} variant="secondary" />
        </>
      ) : null}
      <ActionButton label="Sign out" onPress={handleSignOut} variant="secondary" />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  name: {
    fontSize: 24,
    fontWeight: "700",
  },
  caption: {
    fontSize: 15,
  },
});
