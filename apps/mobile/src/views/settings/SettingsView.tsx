import { useQuery } from "@tanstack/react-query";
import Constants from "expo-constants";
import { router } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { signOut } from "@/auth/authActions";
import { currentUserQueryOptions } from "@/auth/queries";
import { leaveNode } from "@/connection/connectionActions";
import { shortNodeId } from "@/nodes/nodes";
import { THEME_MODES, type ThemeMode } from "@/settings/deviceSettings";
import { chooseThemeMode } from "@/settings/settingsActions";
import { useConnectionStore } from "@/state/connectionStore";
import { useSettingsStore } from "@/state/settingsStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ActionButton from "@/views/ActionButton";
import Icon from "@/views/icon/Icon";
import SettingsSection, { SettingsRow } from "@/views/settings/SettingsSection";
import { Segments } from "@/views/sheets/SheetHeader";

const THEME_LABELS: Record<ThemeMode, string> = { system: "System", light: "Light", dark: "Dark" };
const THEME_OPTIONS = THEME_MODES.map((mode) => ({ value: mode, label: THEME_LABELS[mode] }));

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

/** The phone's settings: appearance, language, the account and the computer, and the app's version. */
export default function SettingsView() {
  const tokens = useThemeTokens();
  const themeMode = useSettingsStore((state) => state.themeMode);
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

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: tokens.colors.backgroundApp }]}>
      <View style={styles.header}>
        <Pressable onPress={goBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <Icon icon={ArrowLeft} size="lg" />
        </Pressable>
        <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>Settings</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="Appearance">
          <SettingsRow label="Theme">
            <Segments options={THEME_OPTIONS} value={themeMode} onChange={handleThemeMode} />
          </SettingsRow>
        </SettingsSection>
        <SettingsSection title="Account">
          <SettingsRow label="Signed in as" value={currentUser.data?.email ?? "…"} />
          <SettingsRow label="Computer" value={nodeId ? `Computer ${shortNodeId(nodeId)}` : "None chosen"}>
            {nodeId ? <ActionButton label="Switch computer" variant="secondary" onPress={switchComputer} /> : null}
          </SettingsRow>
          <SettingsRow label="Sign out of Yishan on this phone">
            <ActionButton label="Sign out" variant="secondary" onPress={handleSignOut} />
          </SettingsRow>
        </SettingsSection>
        <SettingsSection title="About">
          <SettingsRow label="Version" value={version} />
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
