import type { LucideIcon } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { Animated, Easing } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

/** An icon size from the design tokens. */
export type IconSize = "sm" | "md" | "lg";

type Props = {
  /** A Lucide icon, the same one the desktop shows in the same place. */
  icon: LucideIcon;
  size?: IconSize;
  /** The stroke color; the primary text color when left out. */
  color?: string;
  /** Fills the shape in the stroke color at this opacity (0–1), as the desktop does for tinted icons. */
  fillOpacity?: number;
  /** The line width; Lucide's default of 2 when left out. */
  strokeWidth?: number;
  /** Turns the icon, for a running state. */
  spin?: boolean;
  /** Names the icon for screen readers; without it the icon is decorative. */
  label?: string;
};

const SPIN_DURATION_MS = 1000;

/** The app's one way to draw an icon: Lucide, sized and colored from the design tokens. */
export default function Icon({
  icon: Glyph,
  size = "md",
  color,
  fillOpacity,
  strokeWidth,
  spin = false,
  label,
}: Props) {
  const tokens = useThemeTokens();
  const stroke = color ?? tokens.colors.textPrimary;
  const glyph = (
    <Glyph
      size={tokens.iconSize[size]}
      color={stroke}
      fill={fillOpacity ? stroke : "none"}
      fillOpacity={fillOpacity}
      strokeWidth={strokeWidth}
      accessible={label !== undefined}
      accessibilityLabel={label}
      accessibilityElementsHidden={label === undefined}
      importantForAccessibility={label === undefined ? "no-hide-descendants" : "auto"}
    />
  );
  return spin ? <Spinning>{glyph}</Spinning> : glyph;
}

function Spinning({ children }: { children: React.ReactNode }) {
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(turn, { toValue: 1, duration: SPIN_DURATION_MS, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return <Animated.View style={{ transform: [{ rotate }] }}>{children}</Animated.View>;
}
