import type { Task } from "@yishan-io/core/daemon/generated";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";
import TaskBadges from "@/views/tasks/TaskBadges";

type Props = { task: Task; onPress: (taskId: string) => void };

/** One task in the list: its key and title, then its status, priority and tags. */
export default function TaskRow({ task, onPress }: Props) {
  const tokens = useThemeTokens();
  return (
    <Pressable
      onPress={() => onPress(task.id)}
      style={({ pressed }) => [styles.row, pressed ? { backgroundColor: tokens.colors.actionHover } : null]}
      accessibilityRole="button"
    >
      <View style={styles.titleLine}>
        {task.key ? <Text style={[styles.key, { color: tokens.colors.textSecondary }]}>{task.key}</Text> : null}
        <Text style={[styles.title, { color: tokens.colors.textPrimary }]} numberOfLines={2}>
          {task.title}
        </Text>
      </View>
      <TaskBadges status={task.status} priority={task.priority} tags={task.tags} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 10, gap: 6, minHeight: 52 },
  titleLine: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  key: { fontFamily: MONO_FONT, fontSize: 12 },
  title: { flex: 1, fontSize: 15, fontWeight: "600" },
});
