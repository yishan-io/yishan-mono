import type { AutomationRun } from "@yishan-io/core/daemon/generated";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { runDuration } from "@/automations/runDuration";
import type { RunTarget } from "@/automations/runTarget";
import { formatDateTime } from "@/i18n/formatDateTime";
import MarkdownView from "@/markdown/MarkdownView";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ActionButton from "@/views/ActionButton";
import RunStatusIcon from "@/views/automations/RunStatusIcon";
import Icon from "@/views/icon/Icon";

type Props = { run: AutomationRun; target: RunTarget | null; onOpen: (target: RunTarget) => void };

/** One run: its status, time, and why it failed or was skipped; a tap shows what it left. */
export default function RunRow({ run, target, onOpen }: Props) {
  const tokens = useThemeTokens();
  const { t, i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const secondary = { color: tokens.colors.textSecondary };
  const { source, occurredAt } = run.event;
  const details = [
    formatDateTime(occurredAt, i18n.language),
    runDuration(run),
    t(`automations.runs.source.${source}`, { defaultValue: source }),
  ].filter(Boolean);
  return (
    <View style={[styles.run, { borderTopColor: tokens.colors.secondary }]}>
      <Pressable
        onPress={() => setIsOpen((open) => !open)}
        style={styles.head}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <RunStatusIcon status={run.status} />
        <View style={styles.headText}>
          <Text style={[styles.status, { color: tokens.colors.textPrimary }]}>
            {t(`automations.runs.status.${run.status}`, { defaultValue: run.status })}
          </Text>
          <Text style={[styles.detail, secondary]}>{details.join(" · ")}</Text>
        </View>
        <Icon icon={isOpen ? ChevronDown : ChevronRight} size="sm" color={tokens.colors.textSecondary} />
      </Pressable>
      {run.skipReason ? (
        <Text style={[styles.reason, secondary]}>
          {t(`automations.runs.skipReason.${run.skipReason}`, { defaultValue: run.skipReason })}
        </Text>
      ) : null}
      {run.errorMessage ? (
        <Text style={[styles.reason, { color: tokens.colors.tag.red }]} selectable>
          {run.errorMessage}
        </Text>
      ) : null}
      {isOpen ? (
        <View style={styles.output}>
          <RunOutput run={run} />
          {target ? (
            <ActionButton
              variant="secondary"
              label={t(target.sessionKey ? "automations.runs.openChat" : "automations.runs.openWorkspace")}
              onPress={() => onOpen(target)}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** What the run's agent answered or printed, or why there is nothing to show. */
function RunOutput({ run }: { run: AutomationRun }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  if (run.responseBody) return <MarkdownView text={run.responseBody} />;
  const emptyText = () => {
    if (run.status === "skipped") return t("automations.runs.notRun");
    if (run.status === "pending" || run.status === "running") return t("automations.runs.outputPending");
    return t("automations.runs.noOutput");
  };
  return <Text style={[styles.detail, { color: tokens.colors.textSecondary }]}>{emptyText()}</Text>;
}

const styles = StyleSheet.create({
  run: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  headText: { flex: 1, minWidth: 0, gap: 1 },
  status: { fontSize: 14, fontWeight: "600" },
  detail: { fontSize: 13 },
  reason: { fontSize: 13, paddingBottom: 8 },
  output: { gap: 12, paddingBottom: 10 },
});
