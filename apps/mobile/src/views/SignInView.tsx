import { errorText } from "@/i18n/errorText";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";

import { signIn } from "@/auth/authActions";
import type { SignInProvider } from "@/auth/signInUrl";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ActionButton from "@/views/ActionButton";
import ScreenContainer from "@/views/ScreenContainer";

const APP_ICON = require("../../assets/icon.png");

/** Sign-in screen; with `isExpired` it explains that the previous sign-in ran out. */
export default function SignInView({ isExpired }: { isExpired: boolean }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSignIn = useCallback(
    async (provider: SignInProvider) => {
      setIsSigningIn(true);
      setErrorMessage(null);
      try {
        await signIn(provider);
      } catch (error) {
        setErrorMessage(errorText(error, t));
      } finally {
        setIsSigningIn(false);
      }
    },
    [t],
  );

  const handleGoogle = useCallback(() => handleSignIn("google"), [handleSignIn]);

  return (
    <ScreenContainer>
      <Image source={APP_ICON} style={styles.logo} accessibilityIgnoresInvertColors />
      <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>{t("signIn.title")}</Text>
      <Text style={[styles.message, { color: tokens.colors.textSecondary }]}>
        {isExpired ? t("signIn.expired") : t("signIn.prompt")}
      </Text>
      <View style={styles.actions}>
        <ActionButton label={t("signIn.google")} onPress={handleGoogle} isDisabled={isSigningIn} />
      </View>
      {isSigningIn ? <ActivityIndicator color={tokens.colors.primary} /> : null}
      {errorMessage ? (
        <Text style={[styles.message, { color: tokens.colors.textSecondary }]}>{errorMessage}</Text>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  // The button stands apart from the logo and the text above it.
  actions: { marginTop: 24 },
  // The app icon with the corners iOS gives it on the home screen.
  logo: { width: 88, height: 88, borderRadius: 20, alignSelf: "center" },
  title: {
    fontSize: 32,
    fontWeight: "700",
    textAlign: "center",
  },
  message: {
    fontSize: 16,
    textAlign: "center",
  },
});
