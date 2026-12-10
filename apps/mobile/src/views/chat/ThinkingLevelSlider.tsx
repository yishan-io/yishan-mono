import { useEffect, useRef, useState } from "react";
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
 * The thinking level as a bar with one stop per level the model supports. The thumb follows the finger, and the level
 * under it shows; when it is let go it settles on the nearest stop, and only then does the level change. A tap on a
 * stop picks it the same way.
 */
export default function ThinkingLevelSlider({ levels, value, isBusy, isEnabled, onChange }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [trackWidth, setTrackWidth] = useState(0);
  // Where the thumb is while a finger holds it, along the bar; null when let go.
  const [dragX, setDragX] = useState<number | null>(null);
  // The level let go on, shown until the computer reports it or the change fails, so the thumb does not jump back.
  const [pending, setPending] = useState<{ level: string; from: string } | null>(null);
  const wasBusy = useRef(isBusy);
  useEffect(() => {
    if (wasBusy.current && !isBusy) setPending(null);
    wasBusy.current = isBusy;
  }, [isBusy]);
  // Once the reported level moves, it is what shows.
  const shownValue = pending && pending.from === value ? pending.level : value;
  const selectedIndex = Math.max(0, levels.indexOf(shownValue));
  const step = levels.length > 1 ? trackWidth / (levels.length - 1) : 0;
  const shownIndex = dragX === null ? selectedIndex : levelIndexAt(dragX, trackWidth, levels.length);
  const shownLevel = levels[shownIndex] ?? value;
  const thumbLeft = dragX ?? selectedIndex * step;

  // The responder lives across renders; it reads the latest props through this ref. The finger's position is its
  // start on the bar plus how far it moved, which stays right when the finger leaves the bar.
  const latest = useRef({ levels, value, selectedIndex, trackWidth, isEnabled, onChange });
  latest.current = { levels, value, selectedIndex, trackWidth, isEnabled, onChange };
  const start = useRef(0);
  const along = (dx: number) => Math.min(latest.current.trackWidth, Math.max(0, start.current + dx));
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.isEnabled,
      onMoveShouldSetPanResponder: () => latest.current.isEnabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        start.current = event.nativeEvent.locationX - THUMB_SIZE / 2;
        setDragX(along(0));
      },
      onPanResponderMove: (_event, gesture) => setDragX(along(gesture.dx)),
      onPanResponderRelease: (_event, gesture) => {
        setDragX(null);
        const { levels: choices, selectedIndex: selected, trackWidth: width } = latest.current;
        const index = levelIndexAt(along(gesture.dx), width, choices.length);
        const level = choices[index];
        if (!level || index === selected) return;
        setPending({ level, from: latest.current.value });
        latest.current.onChange(level);
      },
      onPanResponderTerminate: () => setDragX(null),
    }),
  ).current;
  const stepBy = (delta: number) => {
    const level = levels[selectedIndex + delta];
    if (!isEnabled || !level) return;
    setPending({ level, from: value });
    onChange(level);
  };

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
        onAccessibilityAction={(event) => stepBy(event.nativeEvent.actionName === "increment" ? 1 : -1)}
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
            dragX !== null ? styles.thumbDragging : null,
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
