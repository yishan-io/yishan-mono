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
import { PROVIDER_CATALOG, getProvider, getProviderName } from "@renderer/domains/model";
import { ProviderMark } from "@renderer/ui/agent/ProviderMark";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuLogIn } from "react-icons/lu";
import { refreshProviders, saveProviderApiKey } from "../../mutations/providerMutations";
import { ProviderSignInPanel } from "./ProviderSignInPanel";
import { useProviderSignIn } from "./useProviderSignIn";

/** Adds a provider to the Yishan agent: an API key, or a subscription (OAuth) sign-in for providers that offer one. */
export function ProviderCredentialDialog({
  mode,
  initialProviderId,
  onClose,
  onSaved,
}: {
  mode: "add" | "edit";
  initialProviderId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();

  const [providerId, setProviderId] = useState(initialProviderId ?? "");
  const [key, setKey] = useState("");
  const [envValues, setEnvValues] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signIn = useProviderSignIn(() => {
    refreshProviders();
    onSaved();
  });
  const isSigningIn = signIn.state.status === "starting" || signIn.state.status === "running";
  const showsSignIn = signIn.state.status !== "idle";

  const provider = getProvider(providerId);
  const canUseApiKey = provider !== undefined && provider.authMode !== "oauth";
  const canSignInAccount = provider !== undefined && provider.authMode !== "api_key";
  const isEdit = mode === "edit";
  const trimmedKey = key.trim();
  const envVars = provider?.envVars ?? [];

  const handleSave = async () => {
    if (!providerId || isSaving || !trimmedKey) {
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const env: Record<string, string> = {};
      for (const name of envVars) {
        const value = envValues[name]?.trim();
        if (value) env[name] = value;
      }
      await saveProviderApiKey({
        provider: providerId,
        key: trimmedKey,
        ...(Object.keys(env).length > 0 ? { env } : {}),
      });
      onSaved();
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

  return (
    <Dialog open onClose={handleClose} maxWidth="sm" fullWidth>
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
              onChange={(event) => {
                signIn.reset();
                setProviderId(event.target.value);
              }}
              disabled={isEdit || isSigningIn}
              aria-label={t("settings.providers.dialog.providerLabel")}
              slotProps={{
                select: {
                  renderValue: (selected) => {
                    return (
                      <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                        <ProviderMark providerId={selected as string} size={16} />
                        <Box component="span">{getProviderName(selected as string)}</Box>
                      </Box>
                    );
                  },
                },
              }}
            >
              {PROVIDER_CATALOG.map((entry) => (
                <MenuItem key={entry.id} value={entry.id}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, width: "100%" }}>
                    <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1, minWidth: 0 }}>
                      <ProviderMark providerId={entry.id} size={16} />
                      <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {entry.name}
                      </Box>
                    </Box>
                    {entry.hasSubscription ? (
                      <Box sx={{ ml: "auto", flexShrink: 0 }}>
                        <Chip size="small" variant="outlined" label={t("settings.providers.dialog.subscriptionTag")} />
                      </Box>
                    ) : null}
                  </Box>
                </MenuItem>
              ))}
            </TextField>
            {provider?.authMode === "oauth" ? (
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
                {t("settings.providers.dialog.oauthOnlyHint")}
              </Typography>
            ) : null}
            {provider?.authMode === "both" ? (
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
                {t("settings.providers.dialog.subscriptionHint")}
              </Typography>
            ) : null}
          </Box>
          {showsSignIn ? (
            <ProviderSignInPanel state={signIn.state} onRespond={(id, value) => void signIn.respond(id, value)} />
          ) : null}
          {canUseApiKey && !showsSignIn ? (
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
          {provider?.envVar && !showsSignIn ? (
            <Typography variant="caption" color="textSecondary">
              {t("settings.providers.dialog.envVarHint", { envVar: provider.envVar })}
            </Typography>
          ) : null}
          {envVars.length > 0 && !showsSignIn ? (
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
        <Button onClick={isSigningIn ? () => void signIn.cancel() : onClose} disabled={isSaving}>
          {t("settings.providers.actions.cancel")}
        </Button>
        {canSignInAccount && !isSigningIn ? (
          <Button
            variant={canUseApiKey && !showsSignIn ? "outlined" : "contained"}
            startIcon={<LuLogIn />}
            onClick={() => void signIn.start(providerId)}
            disabled={isSaving}
          >
            {provider.hasSubscription
              ? t("settings.providers.dialog.signInWithSubscription")
              : t("settings.providers.dialog.signInWithAccount")}
          </Button>
        ) : null}
        {canUseApiKey && !showsSignIn ? (
          <Button variant="contained" onClick={handleSave} disabled={!trimmedKey || isSaving}>
            {isSaving ? t("settings.providers.dialog.saving") : t("settings.providers.actions.save")}
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
}
