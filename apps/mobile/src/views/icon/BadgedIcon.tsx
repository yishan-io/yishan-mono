import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

const BADGE_SIZE = 8;

type Props = {
  children: ReactNode;
  /** The badge's color; no badge when left out. */
  badgeColor?: string;
};

/** An icon with a dot on its top-right corner, ringed in the background color, as the desktop marks unread state. */
export default function BadgedIcon({ children, badgeColor }: Props) {
  const tokens = useThemeTokens();
  return (
    <View style={styles.slot}>
      {children}
      {badgeColor ? (
        <View style={[styles.badge, { backgroundColor: badgeColor, borderColor: tokens.colors.backgroundApp }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute",
    top: -2,
    right: -3,
    width: BADGE_SIZE + 3,
    height: BADGE_SIZE + 3,
    borderRadius: (BADGE_SIZE + 3) / 2,
    borderWidth: 1.5,
  },
});
