import { errorText } from "@/i18n/errorText";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text } from "react-native";

import { signIn } from "@/auth/authActions";
import type { SignInProvider } from "@/auth/signInUrl";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ActionButton from "@/views/ActionButton";
import ScreenContainer from "@/views/ScreenContainer";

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

  const handleGithub = useCallback(() => handleSignIn("github"), [handleSignIn]);
  const handleGoogle = useCallback(() => handleSignIn("google"), [handleSignIn]);

  return (
    <ScreenContainer>
      <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>{t("signIn.title")}</Text>
      <Text style={[styles.message, { color: tokens.colors.textSecondary }]}>
        {isExpired ? t("signIn.expired") : t("signIn.prompt")}
      </Text>
      <ActionButton label={t("signIn.github")} onPress={handleGithub} isDisabled={isSigningIn} />
      <ActionButton label={t("signIn.google")} onPress={handleGoogle} isDisabled={isSigningIn} variant="secondary" />
      {isSigningIn ? <ActivityIndicator color={tokens.colors.primary} /> : null}
      {errorMessage ? (
        <Text style={[styles.message, { color: tokens.colors.textSecondary }]}>{errorMessage}</Text>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 32,
    fontWeight: "700",
  },
  message: {
    fontSize: 16,
  },
});
