import { errorText } from "@/i18n/errorText";
import { useQuery } from "@tanstack/react-query";
import type { AgentSessionModelInfo } from "@yishan-io/core/daemon/generated";
import { Check, Search } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Modal, Pressable, SectionList, StyleSheet, Text, TextInput, View } from "react-native";

import { chooseModel, chooseThinkingLevel } from "@/agentChat/chatActions";
import {
  filterModels,
  groupModelsByProvider,
  isSameModel,
  thinkingLevelChoices,
  thinkingLevelLabel,
} from "@/agentChat/modelChoice";
import { agentModelsQueryOptions } from "@/agentChat/modelQueries";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";
import SheetHeader from "@/views/sheets/SheetHeader";

type Props = {
  sessionId: string;
  model: AgentSessionModelInfo | null;
  thinkingLevel: string;
  isOpen: boolean;
  onClose: () => void;
};

/** Picks the session's model and thinking level, as the desktop's model menu and thinking control do. */
export default function ModelSheet({ sessionId, model, thinkingLevel, isOpen, onClose }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const nodeId = useConnectionStore((state) => state.selectedNodeId);
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");
  const models = useQuery({ ...agentModelsQueryOptions(nodeId ?? ""), enabled: isOpen && isConnected && !!nodeId });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const levels = thinkingLevelChoices(model);
  useEffect(() => {
    if (!isOpen) setQuery("");
  }, [isOpen]);
  const allModels = models.data ?? [];
  const sections = useMemo(
    () => groupModelsByProvider(filterModels(models.data ?? [], query)).map(([title, data]) => ({ title, data })),
    [models.data, query],
  );
  const muted = { color: tokens.colors.textSecondary };

  const run = (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError("");
    action().then(
      () => setBusy(null),
      (reason: unknown) => {
        setBusy(null);
        setError(errorText(reason, t));
      },
    );
  };

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal
      onRequestClose={onClose}
    >
      <View style={[styles.sheet, { backgroundColor: tokens.colors.backgroundApp }]}>
        <SheetHeader onClose={onClose}>
          <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>{t("agentChat.model.title")}</Text>
        </SheetHeader>
        {levels.length > 0 ? (
          <View style={[styles.section, styles.levelsSection]}>
            <Text style={[styles.sectionTitle, muted]}>{t("agentChat.thinkingLevel.title")}</Text>
            <View style={styles.levels}>
              {levels.map((level) => {
                const isSelected = level === thinkingLevel;
                return (
                  <Pressable
                    key={level}
                    onPress={() => run(`level:${level}`, () => chooseThinkingLevel(sessionId, level))}
                    disabled={busy !== null || isSelected}
                    style={[
                      styles.level,
                      { borderColor: isSelected ? tokens.colors.primary : tokens.colors.borderDefault },
                      isSelected ? { backgroundColor: tokens.colors.actionSelected } : null,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                  >
                    {busy === `level:${level}` ? (
                      <ActivityIndicator size="small" />
                    ) : (
                      <Text style={[styles.levelText, { color: tokens.colors.textPrimary }]}>
                        {thinkingLevelLabel(level, t)}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
        <View style={[styles.search, { borderColor: tokens.colors.borderDefault }]}>
          <Icon icon={Search} size="sm" color={tokens.colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("agentChat.model.searchPlaceholder", { count: allModels.length })}
            placeholderTextColor={tokens.colors.textSecondary}
            style={[styles.searchInput, { color: tokens.colors.textPrimary }]}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
            accessibilityLabel={t("agentChat.model.searchLabel")}
          />
        </View>
        <SectionList
          sections={sections}
          keyExtractor={(entry) => `${entry.provider}/${entry.id}`}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <>
              {error ? <Text style={[styles.error, { color: tokens.colors.tag.red }]}>{error}</Text> : null}
              {models.isLoading ? <ActivityIndicator color={tokens.colors.primary} /> : null}
              {models.error ? <Text style={[styles.error, muted]}>{errorText(models.error, t)}</Text> : null}
            </>
          }
          ListEmptyComponent={
            models.data && query.trim() ? (
              <Text style={[styles.error, muted]}>{t("agentChat.model.noMatches")}</Text>
            ) : undefined
          }
          renderSectionHeader={({ section }) => (
            <Text style={[styles.sectionTitle, styles.sectionHeader, muted]}>{section.title}</Text>
          )}
          renderItem={({ item: entry }) => {
            const key = `model:${entry.provider}/${entry.id}`;
            const isSelected = isSameModel(model, entry);
            return (
              <Pressable
                onPress={() => run(key, () => chooseModel(sessionId, entry))}
                disabled={busy !== null || isSelected}
                style={[styles.modelRow, { borderTopColor: tokens.colors.secondary }]}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
              >
                <Text style={[styles.modelName, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
                  {entry.name || entry.id}
                </Text>
                {busy === key ? <ActivityIndicator size="small" /> : null}
                {isSelected ? <Icon icon={Check} size="sm" color={tokens.colors.primary} /> : null}
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  title: { fontSize: 17, fontWeight: "600" },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 4,
    marginBottom: 8,
    paddingHorizontal: 10,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 10,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  sectionHeader: { paddingTop: 18, paddingBottom: 6 },
  section: { gap: 6 },
  levelsSection: { paddingHorizontal: 16, paddingBottom: 8 },
  sectionTitle: { fontSize: 12, fontWeight: "600" },
  levels: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  level: {
    minWidth: 64,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  levelText: { fontSize: 14 },
  modelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  modelName: { flex: 1, fontSize: 15 },
  error: { fontSize: 14 },
});
