import { Box, Button, MenuItem, TextField, Typography } from "@mui/material";
import { PROVIDER_CATALOG, getProvider, getProviderName } from "@renderer/domains/model";
import { ProviderMark } from "@renderer/ui/agent/ProviderMark";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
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
    if (isSigningIn) {
      void signIn.cancel();
      return;
    }
    if (!isSaving) onClose();
  };

  const providerHint =
    provider?.authMode === "oauth"
      ? t("settings.providers.dialog.oauthOnlyHint")
      : provider?.authMode === "both"
        ? t("settings.providers.dialog.subscriptionHint")
        : undefined;
  const keyHelp = [
    trimmedKey.length === 0
      ? t("settings.providers.dialog.keyRequired")
      : isEdit
        ? t("settings.providers.dialog.editKeyHelper")
        : null,
    provider?.envVar ? t("settings.providers.dialog.envVarHint", { envVar: provider.envVar }) : null,
  ]
    .filter(Boolean)
    .join(" ");
  const showsKeyForm = canUseApiKey && !showsSignIn;

  return (
    <FormDialog
      open
      title={isEdit ? t("settings.providers.dialog.editTitle") : t("settings.providers.dialog.addTitle")}
      error={error}
      submitLabel={showsKeyForm ? t("settings.providers.actions.save") : undefined}
      cancelLabel={t("settings.providers.actions.cancel")}
      canSubmit={Boolean(trimmedKey)}
      busy={isSaving}
      extraActions={
        canSignInAccount && !isSigningIn ? (
          <Button
            color="primary"
            variant={showsKeyForm ? "outlined" : "contained"}
            startIcon={<LuLogIn />}
            onClick={() => void signIn.start(providerId)}
            disabled={isSaving}
          >
            {provider.hasSubscription
              ? t("settings.providers.dialog.signInWithSubscription")
              : t("settings.providers.dialog.signInWithAccount")}
          </Button>
        ) : undefined
      }
      onSubmit={() => void handleSave()}
      onClose={handleClose}
    >
      <FormField label={t("settings.providers.dialog.providerLabel")} help={providerHint}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            value={providerId}
            onChange={(event) => {
              signIn.reset();
              setProviderId(event.target.value);
            }}
            disabled={isEdit || isSigningIn}
            slotProps={{
              select: {
                labelId,
                renderValue: (selected) => (
                  <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                    <ProviderMark providerId={selected as string} size={16} />
                    <Box component="span">{getProviderName(selected as string)}</Box>
                  </Box>
                ),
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
                      <Typography variant="caption" color="textSecondary">
                        {t("settings.providers.dialog.subscriptionTag")}
                      </Typography>
                    </Box>
                  ) : null}
                </Box>
              </MenuItem>
            ))}
          </TextField>
        )}
      </FormField>
      {showsSignIn ? (
        <ProviderSignInPanel state={signIn.state} onRespond={(id, value) => void signIn.respond(id, value)} />
      ) : null}
      {showsKeyForm ? (
        <FormField label={t("settings.providers.dialog.keyLabel")} help={keyHelp || undefined}>
          {({ id }) => (
            <TextField
              id={id}
              autoFocus={!isEdit}
              fullWidth
              type="password"
              placeholder={t("settings.providers.dialog.keyPlaceholder")}
              value={key}
              onChange={(event) => setKey(event.target.value)}
              error={trimmedKey.length > 0 && trimmedKey.length < 4}
            />
          )}
        </FormField>
      ) : null}
      {envVars.length > 0 && !showsSignIn
        ? envVars.map((name) => (
            <FormField key={name} label={name}>
              {({ id }) => (
                <TextField
                  id={id}
                  fullWidth
                  value={envValues[name] ?? ""}
                  onChange={(event) => setEnvValues((prev) => ({ ...prev, [name]: event.target.value }))}
                />
              )}
            </FormField>
          ))
        : null}
    </FormDialog>
  );
}
