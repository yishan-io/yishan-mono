import { Alert, Box, Button, CircularProgress, Link, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { openSignInPage } from "../../runtime/providerSignIn";
import type { SignInPrompt, SignInState } from "./providerSignInState";

type ProviderSignInPanelProps = {
  state: SignInState;
  onRespond: (promptId: string, value: string) => void;
};

/** Shows a running subscription sign-in: the browser link, a device code, and any prompt. */
export function ProviderSignInPanel({ state, onRespond }: ProviderSignInPanelProps) {
  const { t } = useTranslation();
  return (
    <Stack spacing={1.5} aria-live="polite">
      {state.status === "starting" ? <StatusLine text={t("settings.providers.signIn.starting")} /> : null}
      {state.authUrl ? (
        <Box>
          <Typography variant="body2">{t("settings.providers.signIn.browserOpened")}</Typography>
          <Link component="button" variant="body2" onClick={() => void openSignInPage(state.authUrl ?? "")}>
            {t("settings.providers.signIn.openAgain")}
          </Link>
        </Box>
      ) : null}
      {state.deviceCode ? <DeviceCode {...state.deviceCode} /> : null}
      {state.prompts.map((prompt) => (
        <PromptInput key={prompt.promptId} prompt={prompt} onRespond={onRespond} />
      ))}
      {state.status === "running" && state.prompts.length === 0 ? (
        <StatusLine text={state.progress ?? t("settings.providers.signIn.waiting")} />
      ) : null}
      {state.info ? (
        <Typography variant="caption" color="textSecondary">
          {state.info}
        </Typography>
      ) : null}
      {state.status === "failed" && state.failure ? (
        <Alert severity={state.failure.reason === "cancelled" ? "info" : "error"}>
          {t(`settings.providers.signIn.failed.${state.failure.reason}`)}
          {state.failure.message && state.failure.reason !== "cancelled" ? ` ${state.failure.message}` : ""}
        </Alert>
      ) : null}
    </Stack>
  );
}

function StatusLine({ text }: { text: string }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <CircularProgress size={14} />
      <Typography variant="body2" color="textSecondary">
        {text}
      </Typography>
    </Box>
  );
}

function DeviceCode({ userCode, verificationUri }: { userCode: string; verificationUri: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(userCode).catch(() => undefined);
    setCopied(true);
  };

  return (
    <Box>
      <Typography variant="body2">{t("settings.providers.signIn.deviceCodeHint")}</Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, my: 0.5 }}>
        <Typography variant="h6" component="code" sx={{ fontFamily: "monospace", letterSpacing: 2 }}>
          {userCode}
        </Typography>
        <Button size="small" onClick={() => void copy()}>
          {copied ? t("settings.providers.signIn.copied") : t("settings.providers.signIn.copyCode")}
        </Button>
      </Box>
      <Link component="button" variant="body2" onClick={() => void openSignInPage(verificationUri)}>
        {verificationUri}
      </Link>
    </Box>
  );
}

function PromptInput({
  prompt,
  onRespond,
}: { prompt: SignInPrompt; onRespond: (promptId: string, value: string) => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  if (prompt.kind === "select") {
    return (
      <Box>
        <Typography variant="body2" sx={{ mb: 0.5 }}>
          {prompt.message}
        </Typography>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
          {(prompt.options ?? []).map((option, index) => (
            <Button
              key={option.id}
              size="small"
              variant={index === 0 ? "contained" : "outlined"}
              color={index === 0 ? "primary" : "inherit"}
              onClick={() => onRespond(prompt.promptId, option.id)}
            >
              {option.label}
            </Button>
          ))}
        </Stack>
      </Box>
    );
  }
  const isManualCode = prompt.kind === "manual_code";
  const trimmed = value.trim();
  return (
    <Box
      component="form"
      onSubmit={(event) => {
        event.preventDefault();
        if (trimmed) onRespond(prompt.promptId, trimmed);
      }}
    >
      <Typography variant="body2" sx={{ mb: 0.5 }}>
        {isManualCode ? t("settings.providers.signIn.pasteCodeHint") : prompt.message}
      </Typography>
      <Stack direction="row" spacing={1}>
        <TextField
          fullWidth
          size="small"
          type={prompt.kind === "secret" ? "password" : "text"}
          placeholder={prompt.placeholder}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          slotProps={{ htmlInput: { "aria-label": prompt.message } }}
        />
        <Button type="submit" variant="outlined" disabled={!trimmed}>
          {t("settings.providers.signIn.submit")}
        </Button>
      </Stack>
    </Box>
  );
}
