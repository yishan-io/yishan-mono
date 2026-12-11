import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { errorText } from "@/i18n/errorText";
import MarkdownView from "@/markdown/MarkdownView";
import { taskDocumentQueryOptions } from "@/tasks/queries";
import type { TaskDocument } from "@/tasks/taskList";
import { useThemeTokens } from "@/theme/useThemeTokens";

type SectionProps = { title: string; text: string | undefined; isLoading?: boolean; error?: unknown };

/** One titled part of a task: Markdown, or a note that nothing is written yet. */
export function TaskSection({ title, text, isLoading = false, error }: SectionProps) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const secondary = { color: tokens.colors.textSecondary };
  const body = () => {
    if (isLoading) return <ActivityIndicator color={tokens.colors.primary} />;
    if (error) return <Text style={[styles.note, secondary]}>{errorText(error, t)}</Text>;
    if (!text?.trim()) return <Text style={[styles.note, secondary]}>{t("tasks.documentEmpty")}</Text>;
    return <MarkdownView text={text} />;
  };
  return (
    <View style={[styles.section, { borderTopColor: tokens.colors.secondary }]}>
      <Text style={[styles.title, secondary]}>{title}</Text>
      {body()}
    </View>
  );
}

type DocumentProps = { nodeId: string; taskId: string; document: TaskDocument };

/** One of a task's documents (plan, notes or outcome), read when shown. */
export default function TaskDocumentSection({ nodeId, taskId, document }: DocumentProps) {
  const { t } = useTranslation();
  const query = useQuery(taskDocumentQueryOptions(nodeId, taskId, document));
  return (
    <TaskSection
      title={t(`tasks.documents.${document}`)}
      text={query.data}
      isLoading={query.isPending}
      error={query.error}
    />
  );
}

const styles = StyleSheet.create({
  section: { gap: 8, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  note: { fontSize: 14 },
});
