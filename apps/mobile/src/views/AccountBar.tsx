import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { signOut } from "@/auth/authActions";
import { currentUserQueryOptions } from "@/auth/queries";
import { useThemeTokens } from "@/theme/useThemeTokens";

/** Who is signed in, with sign-out. */
export default function AccountBar() {
  const tokens = useThemeTokens();
  const currentUser = useQuery(currentUserQueryOptions);

  const handleSignOut = useCallback(() => {
    // fire-and-forget: signOut switches the screen through the auth store.
    void signOut();
  }, []);

  return (
    <View style={styles.row}>
      <Text numberOfLines={1} style={[styles.caption, { color: tokens.colors.textSecondary }]}>
        {currentUser.data?.email ?? " "}
      </Text>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={handleSignOut}>
        <Text style={[styles.caption, { color: tokens.colors.primary }]}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  caption: {
    flexShrink: 1,
    fontSize: 14,
  },
});
