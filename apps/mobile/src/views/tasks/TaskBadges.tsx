import type { ReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

function statusColor(status: string, tokens: ReactNativeThemeTokens): string {
  if (status === "progressing") return tokens.colors.tag.blue;
  if (status === "done") return tokens.colors.tag.green;
  return tokens.colors.textSecondary;
}

function priorityColor(priority: string, tokens: ReactNativeThemeTokens): string {
  if (priority === "high") return tokens.colors.tag.red;
  if (priority === "medium") return tokens.colors.tag.amber;
  return tokens.colors.textSecondary;
}

type Props = { status: string; priority: string; tags?: string[] };

/** A task's status, priority and tags, as one line of small labels. */
export default function TaskBadges({ status, priority, tags = [] }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const tagStyle = [styles.badge, { color: tokens.colors.textSecondary, backgroundColor: tokens.colors.secondary }];
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: statusColor(status, tokens) }]}>
        {t(`tasks.status.${status}`, { defaultValue: status })}
      </Text>
      <Text style={[styles.label, { color: priorityColor(priority, tokens) }]}>
        {t(`tasks.priority.${priority}`, { defaultValue: priority })}
      </Text>
      {tags.map((tag) => (
        <Text key={tag} style={tagStyle} numberOfLines={1}>
          {tag}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  label: { fontSize: 12, fontWeight: "600" },
  badge: { fontSize: 11, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, overflow: "hidden" },
});
