import { Alert, Button, CircularProgress, Stack, Typography } from "@mui/material";
import { login } from "@renderer/domains/session";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SiGoogle } from "react-icons/si";

/** Offers the cloud sign-in, saying why when an earlier sign-in expired. */
export function CloudSignInCard({ expired }: { expired: boolean }) {
  const { t } = useTranslation();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const signIn = async () => {
    setIsSigningIn(true);
    setErrorMessage(null);
    const result = await login();
    if (!result.authenticated) setErrorMessage(result.error || t("settings.account.signInFailed"));
    setIsSigningIn(false);
  };

  return (
    <SettingsCard>
      <Stack spacing={1.5} sx={{ py: 1.5, alignItems: "flex-start" }}>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {t(expired ? "settings.account.expired" : "settings.account.signedOut")}
        </Typography>
        {errorMessage ? (
          <Alert severity="error" role="alert" sx={{ alignSelf: "stretch" }}>
            {errorMessage}
          </Alert>
        ) : null}
        <Button
          color="primary"
          variant="contained"
          size="small"
          onClick={() => void signIn()}
          disabled={isSigningIn}
          startIcon={isSigningIn ? <CircularProgress size={14} color="inherit" /> : <SiGoogle size={14} />}
        >
          {t(isSigningIn ? "settings.account.signingIn" : "settings.account.signIn")}
        </Button>
      </Stack>
    </SettingsCard>
  );
}
