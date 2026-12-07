import { Button, Stack, TextField, Typography } from "@mui/material";
import { createFirstOrganization } from "@renderer/domains/session";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/** Creates the account's first cloud organization, which voice input needs. */
export function CreateOrganizationRow() {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || isCreating) return;
    setIsCreating(true);
    setFailed(false);
    try {
      await createFirstOrganization(trimmed);
      setName("");
    } catch {
      setFailed(true);
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Stack spacing={1} sx={{ py: 1.5 }}>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {t("settings.account.organization.empty")}
      </Typography>
      <Stack direction="row" spacing={1}>
        <TextField
          size="small"
          placeholder={t("settings.account.organization.namePlaceholder")}
          slotProps={{ htmlInput: { "aria-label": t("settings.account.organization.namePlaceholder") } }}
          value={name}
          disabled={isCreating}
          onChange={(event) => setName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            void submit();
          }}
          sx={{ flex: 1 }}
        />
        <Button
          color="primary"
          variant="contained"
          size="small"
          onClick={() => void submit()}
          disabled={!name.trim() || isCreating}
        >
          {t(isCreating ? "settings.account.organization.creating" : "settings.account.organization.create")}
        </Button>
      </Stack>
      {failed ? (
        <Typography variant="caption" color="error">
          {t("settings.account.organization.createFailed")}
        </Typography>
      ) : null}
    </Stack>
  );
}
