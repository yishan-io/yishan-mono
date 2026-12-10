import type { AgentSessionModelInfo } from "@yishan-io/core/daemon/generated";
import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text } from "react-native";

import { modelLabel, thinkingLevelChoices, thinkingLevelLabel } from "@/agentChat/modelChoice";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ModelSheet from "@/views/chat/ModelSheet";
import Icon from "@/views/icon/Icon";
import ProviderMark from "@/views/icon/ProviderMark";

type Props = {
  sessionId: string;
  model: AgentSessionModelInfo | null;
  thinkingLevel: string;
  isEnabled: boolean;
  /** A Claude Code chat's own models; null to list the computer's. */
  sessionModels: AgentSessionModelInfo[] | null;
};

/** The session's model with its provider's mark and its thinking level above the message field; tapping it opens the picker. */
export default function ModelChip({ sessionId, model, thinkingLevel, isEnabled, sessionModels }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [isOpen, setOpen] = useState(false);
  const showsLevel = thinkingLevelChoices(model).length > 0;
  const muted = tokens.colors.textSecondary;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={!isEnabled}
        style={styles.chip}
        accessibilityRole="button"
        accessibilityLabel={t("agentChat.model.chooser")}
      >
        {model ? <ProviderMark providerId={model.provider} isCustom={model.custom === true} size="sm" /> : null}
        <Text style={[styles.model, { color: muted }]} numberOfLines={1}>
          {model ? modelLabel(model) : t("agentChat.model.choose")}
        </Text>
        {showsLevel ? (
          <Text style={[styles.level, { color: muted }]}>· {thinkingLevelLabel(thinkingLevel, t)}</Text>
        ) : null}
        <Icon icon={ChevronDown} size="sm" color={muted} />
      </Pressable>
      <ModelSheet
        sessionId={sessionId}
        model={model}
        thinkingLevel={thinkingLevel}
        sessionModels={sessionModels}
        isOpen={isOpen}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 32,
    alignSelf: "flex-start",
    maxWidth: "100%",
  },
  model: { flexShrink: 1, fontSize: 13 },
  level: { fontSize: 13 },
});
