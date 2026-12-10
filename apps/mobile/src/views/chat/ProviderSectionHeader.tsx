import { ChevronDown, ChevronRight } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";
import ProviderMark from "@/views/icon/ProviderMark";

type Props = {
  name: string;
  providerId: string;
  isCustom: boolean;
  count: number;
  isExpanded: boolean;
  onToggle: () => void;
};

/** A provider over its models in the model sheet: its mark, name and model count; pressing it folds its models. */
export default function ProviderSectionHeader({ name, providerId, isCustom, count, isExpanded, onToggle }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={onToggle}
      style={[styles.row, { borderTopColor: tokens.colors.secondary }]}
      accessibilityRole="button"
      accessibilityState={{ expanded: isExpanded }}
    >
      <Icon icon={isExpanded ? ChevronDown : ChevronRight} size="sm" color={tokens.colors.textSecondary} />
      <ProviderMark providerId={providerId} isCustom={isCustom} />
      <Text style={[styles.name, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
        {name}
      </Text>
      <Text style={[styles.count, { color: tokens.colors.textSecondary }]}>
        {t("agentChat.model.count", { count })}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  name: { flex: 1, fontSize: 15, fontWeight: "600" },
  count: { fontSize: 12 },
});
