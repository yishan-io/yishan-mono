import type { ToolGroup } from "@yishan-io/core/agentChat";
import { ChevronDown, ChevronRight, Layers } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { formatToolGroupSummary } from "@/agentChat/toolGroupSummary";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ThinkingBlock from "@/views/chat/ThinkingBlock";
import ToolCallRow from "@/views/chat/ToolCallRow";
import { useRememberedToggle } from "@/views/chat/useRememberedToggle";
import Icon from "@/views/icon/Icon";

type Props = {
  group: ToolGroup;
  /** The turn still works: a closed group shows its calls in progress. */
  showsRunning: boolean;
};

/** Tool calls in a row, closed at first under a count of what they did, as on the desktop. */
export default function ToolGroupView({ group, showsRunning }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [isOpen, toggle] = useRememberedToggle(`tool-run:${group.id}`);
  const shown = isOpen ? group.members : showsRunning ? group.pendingMembers : [];
  const isLive = showsRunning && group.isLive;
  return (
    <View>
      <Pressable
        onPress={toggle}
        style={styles.header}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <Icon icon={Layers} size="sm" color={tokens.colors.textSecondary} />
        <Text
          style={[
            styles.summary,
            isLive ? { color: tokens.colors.primary, fontWeight: "600" } : { color: tokens.colors.textSecondary },
          ]}
          numberOfLines={1}
        >
          {formatToolGroupSummary(group.summaryItems, t)}
        </Text>
        <Icon icon={isOpen ? ChevronDown : ChevronRight} size="sm" color={tokens.colors.textSecondary} />
      </Pressable>
      {shown.length > 0 ? (
        <View style={[styles.members, { borderLeftColor: tokens.colors.borderDefault }]}>
          {shown.map((member) =>
            member.kind === "thinking" ? (
              <ThinkingBlock key={member.key} block={member} />
            ) : (
              <ToolCallRow key={member.callId} card={member} />
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36 },
  summary: { flexShrink: 1, fontSize: 13 },
  members: { marginLeft: 7, paddingLeft: 12, borderLeftWidth: 1, borderStyle: "dotted" },
});
