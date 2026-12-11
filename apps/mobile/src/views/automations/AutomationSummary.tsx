import type { Automation } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { triggerText } from "@/automations/automationText";
import { formatDateTime } from "@/i18n/formatDateTime";
import { useThemeTokens } from "@/theme/useThemeTokens";
import RunStatusIcon from "@/views/automations/RunStatusIcon";

/** An automation at a glance: active or paused, what triggers it, its next run and how the last one went. */
export default function AutomationSummary({ automation }: { automation: Automation }) {
  const tokens = useThemeTokens();
  const { t, i18n } = useTranslation();
  const { status, trigger, nextFireAt, lastRun } = automation;
  const isActive = status === "active";
  const secondary = [styles.text, { color: tokens.colors.textSecondary }];
  const lastRunText = () => {
    if (!lastRun) return t("automations.neverRun");
    const result = t(`automations.runs.status.${lastRun.status}`, { defaultValue: lastRun.status });
    if (!lastRun.finishedAt) return result;
    return t("automations.lastRun", { status: result, time: formatDateTime(lastRun.finishedAt, i18n.language) });
  };
  return (
    <View style={styles.summary}>
      <View style={styles.line}>
        <Text style={[styles.status, { color: isActive ? tokens.colors.tag.green : tokens.colors.textSecondary }]}>
          {t(`automations.status.${status}`, { defaultValue: status })}
        </Text>
        <Text style={[secondary, styles.trigger]} numberOfLines={1}>
          {triggerText(trigger, t)}
        </Text>
      </View>
      {isActive && nextFireAt ? (
        <Text style={secondary}>{t("automations.nextRun", { time: formatDateTime(nextFireAt, i18n.language) })}</Text>
      ) : null}
      <View style={styles.line}>
        {lastRun ? <RunStatusIcon status={lastRun.status} /> : null}
        <Text style={secondary}>{lastRunText()}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 4 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  status: { fontSize: 12, fontWeight: "600" },
  text: { fontSize: 13 },
  trigger: { flexShrink: 1 },
});
