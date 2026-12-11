import type { Automation } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { actionFields, actionText, triggerText } from "@/automations/automationText";
import { useThemeTokens } from "@/theme/useThemeTokens";

/** Lines of a long text, such as a prompt, shown until it is tapped. */
const CLOSED_LINES = 4;

/** What an automation is set up to do, read only: its trigger, then its action and that action's settings. */
export default function AutomationFields({ automation }: { automation: Automation }) {
  const { t } = useTranslation();
  const { trigger, action } = automation;
  const timezone = trigger.schedule?.timezone;
  return (
    <View style={styles.fields}>
      <Field
        label={t("automations.fields.trigger")}
        text={timezone ? `${triggerText(trigger, t)} · ${timezone}` : triggerText(trigger, t)}
      />
      <Field label={t("automations.fields.action")} text={actionText(action, t)} />
      {actionFields(action).map(({ key, text }) => (
        <Field
          key={key}
          label={t(`automations.fields.${key}`)}
          text={key === "agent" ? t(`common.agents.${text}`, { defaultValue: text }) : text}
        />
      ))}
    </View>
  );
}

/** One setting; a tap shows all of a long text, or its first lines again. */
function Field({ label, text }: { label: string; text: string }) {
  const tokens = useThemeTokens();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: tokens.colors.textSecondary }]}>{label}</Text>
      <Text
        style={[styles.text, { color: tokens.colors.textPrimary }]}
        numberOfLines={isOpen ? undefined : CLOSED_LINES}
        onPress={() => setIsOpen((open) => !open)}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: 10 },
  field: { gap: 2 },
  label: { fontSize: 12 },
  text: { fontSize: 14, lineHeight: 20 },
});
