import type { ThinkingDisplay } from "@yishan-io/core/agentChat";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";

/** One thinking block, closed at first: "Thinking"/"Thought", its summary, and the full text when opened. */
export default function ThinkingBlock({ block }: { block: ThinkingDisplay }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [isOpen, setOpen] = useState(false);
  const muted = { color: tokens.colors.textSecondary };
  return (
    <View>
      <Pressable
        onPress={() => setOpen(!isOpen)}
        disabled={!block.hasDetails}
        style={styles.header}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <Text style={[styles.label, muted]}>
          {block.isStreaming ? t("agentChat.thinking.active") : t("agentChat.thinking.done")}
        </Text>
        {block.summary ? (
          <Text style={[styles.summary, muted]} numberOfLines={1}>
            {block.summary}
          </Text>
        ) : (
          <View style={styles.spacer} />
        )}
        {block.hasDetails ? (
          <Icon icon={isOpen ? ChevronDown : ChevronRight} size="sm" color={tokens.colors.textSecondary} />
        ) : null}
      </Pressable>
      {isOpen && block.hasDetails ? (
        <Text style={[styles.body, muted]} selectable>
          {block.text}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 32 },
  label: { fontSize: 12 },
  summary: { flex: 1, fontSize: 13, fontStyle: "italic" },
  spacer: { flex: 1 },
  body: { fontSize: 13, lineHeight: 19, fontStyle: "italic", paddingHorizontal: 8, paddingBottom: 6 },
});
