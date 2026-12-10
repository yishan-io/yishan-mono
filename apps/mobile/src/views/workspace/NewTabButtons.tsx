import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { errorText } from "@/i18n/errorText";
import { useThemeTokens } from "@/theme/useThemeTokens";
import SessionIcon from "@/views/workspace/SessionIcon";
import { kindLabel } from "@/views/workspace/sessionStatus";
import type { SessionKind } from "@/workspaces/workspaceSessions";

const NEW_TAB_KINDS: readonly SessionKind[] = ["ys", "terminal", "claude"];

type Props = {
  isEnabled: boolean;
  /** Opens the tab; the menu closes once it resolves. */
  onNewTab: (kind: SessionKind) => Promise<void>;
};

/** The row of new tabs under the tab list: a ys chat, a terminal or Claude Code, one at a time. */
export default function NewTabButtons({ isEnabled, onNewTab }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [pending, setPending] = useState<SessionKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = async (kind: SessionKind) => {
    setPending(kind);
    setError(null);
    try {
      await onNewTab(kind);
    } catch (openError) {
      setError(errorText(openError, t));
    } finally {
      setPending(null);
    }
  };

  return (
    <View style={[styles.section, { borderTopColor: tokens.colors.borderDefault }]}>
      <Text style={[styles.title, { color: tokens.colors.textSecondary }]}>{t("workspace.tabs.new")}</Text>
      <View style={styles.buttons}>
        {NEW_TAB_KINDS.map((kind) => (
          <Pressable
            key={kind}
            style={[styles.button, { borderColor: tokens.colors.borderDefault }]}
            onPress={() => void open(kind)}
            disabled={!isEnabled || pending !== null}
            accessibilityRole="button"
            accessibilityLabel={t("workspace.tabs.newLabel", { kind: kindLabel(kind, t) })}
          >
            {pending === kind ? <ActivityIndicator size="small" /> : <SessionIcon kind={kind} status="idle" />}
            <Text style={[styles.label, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
              {kindLabel(kind, t)}
            </Text>
          </Pressable>
        ))}
      </View>
      {error ? <Text style={[styles.error, { color: tokens.colors.tag.red }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
  },
  title: { fontSize: 13, fontWeight: "600" },
  buttons: { flexDirection: "row", gap: 8 },
  button: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 6,
  },
  label: { fontSize: 14, fontWeight: "600", flexShrink: 1 },
  error: { fontSize: 13 },
});
