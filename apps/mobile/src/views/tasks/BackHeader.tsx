import { router } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";

/** Back to the screen before, or home when the screen was opened directly. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

/** A pushed screen's top row: back, then its title. */
export default function BackHeader({ title }: { title: string }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  return (
    <View style={styles.header}>
      <Pressable
        onPress={goBack}
        style={styles.back}
        accessibilityRole="button"
        accessibilityLabel={t("common.actions.back")}
      >
        <Icon icon={ArrowLeft} size="lg" />
      </Pressable>
      <Text style={[styles.title, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, minHeight: 48 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flexShrink: 1, fontSize: 20, fontWeight: "700" },
});
