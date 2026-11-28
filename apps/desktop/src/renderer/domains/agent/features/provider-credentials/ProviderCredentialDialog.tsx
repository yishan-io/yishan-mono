import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuLogIn } from "react-icons/lu";
import { saveProviderApiKey } from "../../commands/ysProviderCommands";
import {
  PI_PROVIDER_CATALOG,
  getPiProviderCatalogEntry,
  getPiProviderDisplayName,
  isPiProviderApiKeyCapable,
  isPiProviderOAuthCapable,
  isPiProviderSubscriptionCapable,
} from "../../providers/piProviders";
import { ProviderMark } from "../../ui/ProviderMark";
import { ProviderSignInPanel } from "./ProviderSignInPanel";
import { useProviderSignIn } from "./useProviderSignIn";

export type ProviderCredentialDialogMode = "add" | "edit";

/**
 * Adds a provider to the Yishan agent: an API key, or a subscription (OAuth)
 * sign-in for providers that offer one.
 */
export function ProviderCredentialDialog({
  open,
  mode,
  initialProviderId,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: ProviderCredentialDialogMode;
  initialProviderId?: string;
  onClose: () => void;
  onSaved: (providerId?: string) => void;
}) {
  const { t } = useTranslation();

  const [providerId, setProviderId] = useState(initialProviderId ?? "");
  const [key, setKey] = useState("");
  const [envValues, setEnvValues] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handleSignedIn = useCallback((signedInProvider: string) => onSaved(signedInProvider), [onSaved]);
  const signIn = useProviderSignIn(handleSignedIn);
  const { reset: resetSignIn } = signIn;

  useEffect(() => {
    if (open) {
      setProviderId(initialProviderId ?? "");
      setKey("");
      setEnvValues({});
      setError(null);
      setIsSaving(false);
    }
    resetSignIn();
  }, [open, initialProviderId, resetSignIn]);

  const selectedEntry = getPiProviderCatalogEntry(providerId);
  const canUseApiKey = isPiProviderApiKeyCapable(providerId);
  const canSignIn = isPiProviderOAuthCapable(providerId);
  const isSubscription = isPiProviderSubscriptionCapable(providerId);
  const signInStatus = signIn.state.status;
  const isSigningIn = signInStatus === "starting" || signInStatus === "running";
  const showSignIn = signInStatus !== "idle";
  const isEdit = mode === "edit";
  const trimmedKey = key.trim();
  const envVars = selectedEntry?.envVars ?? [];

  const handleSave = async () => {
    if (!providerId || isSaving || !trimmedKey) {
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const env = envVars.reduce<Record<string, string>>((acc, name) => {
        const value = envValues[name]?.trim();
        if (value) {
          acc[name] = value;
        }
        return acc;
      }, {});
      await saveProviderApiKey(providerId, trimmedKey, Object.keys(env).length > 0 ? env : undefined);
      onSaved(providerId);
    } catch (err) {
      setError(getErrorMessage(err));
      setIsSaving(false);
    }
  };

  const handleClose = () => {
    if (!isSaving && !isSigningIn) {
      onClose();
    }
  };

  const handleSelectProvider = (nextProviderId: string) => {
    resetSignIn();
    setProviderId(nextProviderId);
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {isEdit ? t("settings.providers.dialog.editTitle") : t("settings.providers.dialog.addTitle")}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
              {t("settings.providers.dialog.providerLabel")}
            </Typography>
            <TextField
              select
              fullWidth
              value={providerId}
              onChange={(event) => handleSelectProvider(event.target.value)}
              disabled={isEdit || isSigningIn}
              aria-label={t("settings.providers.dialog.providerLabel")}
              slotProps={{
                select: {
                  renderValue: (selected) => {
                    return (
                      <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                        <ProviderMark providerId={selected as string} size={16} />
                        <Box component="span">{getPiProviderDisplayName(selected as string)}</Box>
                      </Box>
                    );
                  },
                },
              }}
            >
              {PI_PROVIDER_CATALOG.map((entry) => {
                const isSubscription = isPiProviderSubscriptionCapable(entry.id);
                return (
                  <MenuItem key={entry.id} value={entry.id}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1, width: "100%" }}>
                      <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1, minWidth: 0 }}>
                        <ProviderMark providerId={entry.id} size={16} />
                        <Box
                          component="span"
                          sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                        >
                          {entry.name}
                        </Box>
                      </Box>
                      {isSubscription ? (
                        <Box sx={{ ml: "auto", flexShrink: 0 }}>
                          <Chip
                            size="small"
                            variant="outlined"
                            label={t("settings.providers.dialog.subscriptionTag")}
                          />
                        </Box>
                      ) : null}
                    </Box>
                  </MenuItem>
                );
              })}
            </TextField>
            {selectedEntry?.authMode === "oauth" ? (
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
                {t("settings.providers.dialog.oauthOnlyHint")}
              </Typography>
            ) : null}
            {selectedEntry?.authMode === "both" ? (
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
                {t("settings.providers.dialog.subscriptionHint")}
              </Typography>
            ) : null}
          </Box>
          {showSignIn ? (
            <ProviderSignInPanel state={signIn.state} onRespond={(id, value) => void signIn.respond(id, value)} />
          ) : null}
          {canUseApiKey && !showSignIn ? (
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {t("settings.providers.dialog.keyLabel")}
              </Typography>
              <TextField
                autoFocus={!isEdit}
                fullWidth
                type="password"
                placeholder={t("settings.providers.dialog.keyPlaceholder")}
                value={key}
                onChange={(event) => setKey(event.target.value)}
                aria-label={t("settings.providers.dialog.keyLabel")}
                error={trimmedKey.length > 0 && trimmedKey.length < 4}
                helperText={
                  trimmedKey.length === 0
                    ? t("settings.providers.dialog.keyRequired")
                    : isEdit
                      ? t("settings.providers.dialog.editKeyHelper")
                      : undefined
                }
              />
            </Box>
          ) : null}
          {selectedEntry?.envVar && !showSignIn ? (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {t("settings.providers.dialog.envVarHint", { envVar: selectedEntry.envVar })}
            </Typography>
          ) : null}
          {envVars.length > 0 && !showSignIn ? (
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {t("settings.providers.dialog.envSection")}
              </Typography>
              {envVars.map((name) => (
                <TextField
                  key={name}
                  fullWidth
                  size="small"
                  sx={{ mb: 1 }}
                  label={name}
                  placeholder={name}
                  value={envValues[name] ?? ""}
                  onChange={(event) => setEnvValues((prev) => ({ ...prev, [name]: event.target.value }))}
                  aria-label={`${t("settings.providers.dialog.envSection")} ${name}`}
                />
              ))}
            </Box>
          ) : null}
          {error ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={isSigningIn ? () => void signIn.cancel() : handleClose} disabled={isSaving}>
          {t("settings.providers.actions.cancel")}
        </Button>
        {canSignIn && !isSigningIn ? (
          <Button
            variant={canUseApiKey && !showSignIn ? "outlined" : "contained"}
            startIcon={<LuLogIn />}
            onClick={() => void signIn.start(providerId)}
            disabled={!providerId || isSaving}
          >
            {isSubscription
              ? t("settings.providers.dialog.signInWithSubscription")
              : t("settings.providers.dialog.signInWithAccount")}
          </Button>
        ) : null}
        {canUseApiKey && !showSignIn ? (
          <Button variant="contained" onClick={handleSave} disabled={!providerId || !trimmedKey || isSaving}>
            {isSaving ? t("settings.providers.dialog.saving") : t("settings.providers.actions.save")}
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
}
