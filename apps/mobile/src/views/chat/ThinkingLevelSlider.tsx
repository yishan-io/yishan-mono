import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, type LayoutChangeEvent, PanResponder, StyleSheet, Text, View } from "react-native";

import { thinkingLevelLabel } from "@/agentChat/modelChoice";
import { useThemeTokens } from "@/theme/useThemeTokens";

const THUMB_SIZE = 24;
const NODE_SIZE = 10;

type Props = {
  levels: readonly string[];
  value: string;
  isBusy: boolean;
  isEnabled: boolean;
  /** Called once the thumb is let go on another level. */
  onChange: (level: string) => void;
};

/** The level closest to a point along the track. */
function levelIndexAt(x: number, width: number, count: number): number {
  if (count <= 1 || width <= 0) return 0;
  const step = width / (count - 1);
  return Math.min(count - 1, Math.max(0, Math.round(x / step)));
}

/**
 * The thinking level as a bar with one stop per level the model supports: drag the thumb or tap a stop. The level
 * changes when the thumb is let go; while dragging, the stop under it is shown.
 */
export default function ThinkingLevelSlider({ levels, value, isBusy, isEnabled, onChange }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [trackWidth, setTrackWidth] = useState(0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const selectedIndex = Math.max(0, levels.indexOf(value));
  const shownIndex = dragIndex ?? selectedIndex;
  const shownLevel = levels[shownIndex] ?? value;

  // The responder lives across renders; it reads the latest props through this ref.
  const latest = useRef({ levels, selectedIndex, trackWidth, isEnabled, onChange });
  latest.current = { levels, selectedIndex, trackWidth, isEnabled, onChange };
  const indexAt = (x: number) => levelIndexAt(x, latest.current.trackWidth, latest.current.levels.length);
  const commit = (index: number) => {
    setDragIndex(null);
    const level = latest.current.levels[index];
    if (level && index !== latest.current.selectedIndex) latest.current.onChange(level);
  };
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.isEnabled,
      onMoveShouldSetPanResponder: () => latest.current.isEnabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => setDragIndex(indexAt(event.nativeEvent.locationX - THUMB_SIZE / 2)),
      onPanResponderMove: (event) => setDragIndex(indexAt(event.nativeEvent.locationX - THUMB_SIZE / 2)),
      onPanResponderRelease: (event) => commit(indexAt(event.nativeEvent.locationX - THUMB_SIZE / 2)),
      onPanResponderTerminate: () => setDragIndex(null),
    }),
  ).current;

  const step = levels.length > 1 ? trackWidth / (levels.length - 1) : 0;
  const thumbLeft = shownIndex * step;
  const active = isEnabled ? tokens.colors.primary : tokens.colors.textSecondary;
  const handleLayout = (event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width - THUMB_SIZE);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: tokens.colors.textSecondary }]}>{t("agentChat.thinkingLevel.title")}</Text>
        {isBusy ? <ActivityIndicator size="small" /> : null}
        <Text style={[styles.value, { color: tokens.colors.textPrimary }]}>{thinkingLevelLabel(shownLevel, t)}</Text>
      </View>
      <View
        style={styles.touchArea}
        onLayout={handleLayout}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t("agentChat.thinkingLevel.title")}
        accessibilityValue={{ text: thinkingLevelLabel(value, t) }}
        accessibilityState={{ disabled: !isEnabled }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) => {
          const next = selectedIndex + (event.nativeEvent.actionName === "increment" ? 1 : -1);
          if (isEnabled && next >= 0 && next < levels.length) commit(next);
        }}
        {...responder.panHandlers}
      >
        {/* Only the bar takes touches, so positions are along it, not inside a stop or the thumb. */}
        <View pointerEvents="none" style={[styles.track, { backgroundColor: tokens.colors.borderDefault }]} />
        <View pointerEvents="none" style={[styles.track, styles.fill, { width: thumbLeft, backgroundColor: active }]} />
        {levels.map((level, index) => (
          <View
            key={level}
            pointerEvents="none"
            style={[
              styles.node,
              {
                left: THUMB_SIZE / 2 + index * step - NODE_SIZE / 2,
                backgroundColor: index <= shownIndex ? active : tokens.colors.backgroundApp,
                borderColor: index <= shownIndex ? active : tokens.colors.borderDefault,
              },
            ]}
          />
        ))}
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            { left: thumbLeft, backgroundColor: tokens.colors.backgroundApp, borderColor: active },
            dragIndex !== null ? styles.thumbDragging : null,
          ]}
        />
      </View>
      <View style={styles.labels}>
        {levels.map((level, index) => {
          // Each name sits under its stop; the first and last keep to the bar's ends.
          const isFirst = index === 0;
          const isLast = index === levels.length - 1 && levels.length > 1;
          const center = THUMB_SIZE / 2 + index * step;
          const place = isFirst
            ? { left: 0, textAlign: "left" as const }
            : isLast
              ? { right: 0, textAlign: "right" as const }
              : { left: center - step / 2, textAlign: "center" as const };
          return (
            <Text
              key={level}
              numberOfLines={1}
              style={[
                styles.label,
                place,
                {
                  width: isFirst || isLast ? step / 2 + THUMB_SIZE / 2 : step,
                  color: index === shownIndex ? tokens.colors.textPrimary : tokens.colors.textSecondary,
                },
              ]}
            >
              {thinkingLevelLabel(level, t)}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 6 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 12, fontWeight: "600" },
  value: { fontSize: 14, fontWeight: "600" },
  touchArea: { height: 40, justifyContent: "center" },
  track: {
    position: "absolute",
    left: THUMB_SIZE / 2,
    right: THUMB_SIZE / 2,
    height: 4,
    borderRadius: 2,
  },
  fill: { right: undefined },
  node: {
    position: "absolute",
    width: NODE_SIZE,
    height: NODE_SIZE,
    borderRadius: NODE_SIZE / 2,
    borderWidth: 2,
  },
  thumb: {
    position: "absolute",
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    borderWidth: 3,
  },
  thumbDragging: { transform: [{ scale: 1.15 }] },
  labels: { height: 16 },
  label: { position: "absolute", fontSize: 11 },
});
