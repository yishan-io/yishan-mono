import { useQuery } from "@tanstack/react-query";
import Constants from "expo-constants";
import { router } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { signOut } from "@/auth/authActions";
import { currentUserQueryOptions } from "@/auth/queries";
import { leaveNode } from "@/connection/connectionActions";
import { shortNodeId } from "@/nodes/nodes";
import { LANGUAGE_PREFERENCES, type LanguagePreference, THEME_MODES, type ThemeMode } from "@/settings/deviceSettings";
import { chooseLanguage, chooseThemeMode } from "@/settings/settingsActions";
import { useConnectionStore } from "@/state/connectionStore";
import { useSettingsStore } from "@/state/settingsStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ActionButton from "@/views/ActionButton";
import Icon from "@/views/icon/Icon";
import SettingsSection, { SettingsRow } from "@/views/settings/SettingsSection";
import { Segments } from "@/views/sheets/SheetHeader";

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

/** The phone's settings: appearance, language, the account and the computer, and the app's version. */
export default function SettingsView() {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const themeMode = useSettingsStore((state) => state.themeMode);
  const language = useSettingsStore((state) => state.language);
  const nodeId = useConnectionStore((state) => state.selectedNodeId);
  const currentUser = useQuery(currentUserQueryOptions);
  const version = Constants.expoConfig?.version ?? "";

  const switchComputer = () => {
    leaveNode();
    goBack();
  };
  const handleSignOut = () => {
    goBack();
    // fire-and-forget: signOut switches the home screen to sign-in through the auth store.
    void signOut();
  };
  const handleThemeMode = (mode: ThemeMode) => {
    chooseThemeMode(mode).catch((error: unknown) => console.warn("Saving the theme mode failed", error));
  };
  const handleLanguage = (choice: LanguagePreference) => {
    chooseLanguage(choice).catch((error: unknown) => console.warn("Saving the language failed", error));
  };
  const themeOptions = THEME_MODES.map((mode) => ({
    value: mode,
    label:
      mode === "system" ? t("settings.appearance.theme.followSystem") : t(`settings.appearance.theme.options.${mode}`),
  }));
  // The language names stay in their own language, so a user who cannot read the current one still finds theirs.
  const languageOptions = LANGUAGE_PREFERENCES.map((choice) => ({
    value: choice,
    label: choice === "system" ? t("settings.language.followSystem") : t(`settings.language.options.${choice}`),
  }));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: tokens.colors.backgroundApp }]}>
      <View style={styles.header}>
        <Pressable
          onPress={goBack}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={t("common.actions.back")}
        >
          <Icon icon={ArrowLeft} size="lg" />
        </Pressable>
        <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>{t("settings.title")}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title={t("settings.items.appearance")}>
          <SettingsRow label={t("settings.appearance.theme.title")}>
            <Segments options={themeOptions} value={themeMode} onChange={handleThemeMode} />
          </SettingsRow>
          <SettingsRow label={t("settings.items.language")}>
            <Segments options={languageOptions} value={language} onChange={handleLanguage} />
          </SettingsRow>
        </SettingsSection>
        <SettingsSection title={t("settings.sections.account")}>
          <SettingsRow label={t("settings.account.signedInAs")} value={currentUser.data?.email ?? "…"} />
          <SettingsRow
            label={t("settings.account.computer")}
            value={nodeId ? t("nodes.computer", { id: shortNodeId(nodeId) }) : t("settings.account.noComputer")}
          >
            {nodeId ? (
              <ActionButton label={t("settings.account.switchComputer")} variant="secondary" onPress={switchComputer} />
            ) : null}
          </SettingsRow>
          <SettingsRow label={t("settings.account.signOutHint")}>
            <ActionButton label={t("settings.account.signOut")} variant="secondary" onPress={handleSignOut} />
          </SettingsRow>
        </SettingsSection>
        <SettingsSection title={t("settings.items.about")}>
          <SettingsRow label={t("settings.daemon.rows.version")} value={version} />
        </SettingsSection>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, minHeight: 48 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "700" },
  content: { padding: 16, paddingBottom: 40, gap: 20 },
});
