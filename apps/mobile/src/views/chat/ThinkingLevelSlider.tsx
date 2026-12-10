import Slider from "@react-native-community/slider";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, type LayoutChangeEvent, StyleSheet, Text, View } from "react-native";

import { thinkingLevelLabel } from "@/agentChat/modelChoice";
import { useThemeTokens } from "@/theme/useThemeTokens";

/** Half the width of the native thumb: the first and last stops sit this far in from the slider's ends. */
const THUMB_INSET = 15;

type Props = {
  levels: readonly string[];
  value: string;
  isBusy: boolean;
  isEnabled: boolean;
  /** Called once the thumb is let go on another level. */
  onChange: (level: string) => void;
};

/**
 * The thinking level on the system slider, one stop per level the model supports. The system slider keeps the drag
 * from the sheet's swipe and follows the finger off the bar; the level under the thumb shows while dragging, and the
 * level changes only when the thumb is let go.
 */
export default function ThinkingLevelSlider({ levels, value, isBusy, isEnabled, onChange }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  // The level let go on, shown until the computer reports a level or the change fails, so the thumb does not jump back.
  const [pending, setPending] = useState<{ level: string; from: string } | null>(null);
  const wasBusy = useRef(isBusy);
  useEffect(() => {
    if (wasBusy.current && !isBusy) setPending(null);
    wasBusy.current = isBusy;
  }, [isBusy]);
  const settled = pending && pending.from === value ? pending.level : value;
  const settledIndex = Math.max(0, levels.indexOf(settled));
  const shownIndex = dragIndex ?? settledIndex;
  const last = levels.length - 1;
  const step = last > 0 ? (width - 2 * THUMB_INSET) / last : 0;

  const handleComplete = (position: number) => {
    setDragIndex(null);
    const index = Math.round(position);
    const level = levels[index];
    if (!level || index === settledIndex) return;
    setPending({ level, from: value });
    onChange(level);
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: tokens.colors.textSecondary }]}>{t("agentChat.thinkingLevel.title")}</Text>
        {isBusy ? <ActivityIndicator size="small" /> : null}
        <Text style={[styles.value, { color: tokens.colors.textPrimary }]}>
          {thinkingLevelLabel(levels[shownIndex] ?? value, t)}
        </Text>
      </View>
      <Slider
        style={styles.slider}
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
        minimumValue={0}
        maximumValue={Math.max(last, 1)}
        step={1}
        value={settledIndex}
        disabled={!isEnabled || last < 1}
        tapToSeek
        minimumTrackTintColor={tokens.colors.primary}
        maximumTrackTintColor={tokens.colors.borderDefault}
        onValueChange={(position) => setDragIndex(Math.round(position))}
        onSlidingComplete={handleComplete}
        accessibilityLabel={t("agentChat.thinkingLevel.title")}
        accessibilityValue={{ text: thinkingLevelLabel(settled, t) }}
      />
      <View style={styles.labels}>
        {levels.map((level, index) => {
          // Each name sits under its stop; the first and last keep to the slider's ends.
          const center = THUMB_INSET + index * step;
          const place =
            index === 0
              ? { left: 0, width: THUMB_INSET + step / 2, textAlign: "left" as const }
              : index === last
                ? { right: 0, width: THUMB_INSET + step / 2, textAlign: "right" as const }
                : { left: center - step / 2, width: step, textAlign: "center" as const };
          return (
            <Text
              key={level}
              numberOfLines={1}
              style={[
                styles.label,
                place,
                { color: index === shownIndex ? tokens.colors.textPrimary : tokens.colors.textSecondary },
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
  root: { gap: 4 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 12, fontWeight: "600" },
  value: { fontSize: 14, fontWeight: "600" },
  slider: { height: 40 },
  labels: { height: 16 },
  label: { position: "absolute", fontSize: 11 },
});
