import { Button, Stack, TextField, Typography } from "@mui/material";
import { createFirstOrganization } from "@renderer/domains/session";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuBuilding2 } from "react-icons/lu";
import { OnboardingLayout } from "./OnboardingLayout";

/** Renders the required first-organization setup for signed-in users without organizations. */
export function OnboardOrgView() {
  const { t } = useTranslation();
  const [organizationName, setOrganizationName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const submit = () => {
    const normalizedOrganizationName = organizationName.trim();
    if (!normalizedOrganizationName || isCreating) {
      return;
    }

    setIsCreating(true);
    setErrorMessage(null);

    void (async () => {
      try {
        await createFirstOrganization(normalizedOrganizationName);
        setOrganizationName("");
      } catch {
        setErrorMessage(t("org.menu.newOrganizationFailed"));
      } finally {
        setIsCreating(false);
      }
    })();
  };

  return (
    <OnboardingLayout
      icon={<LuBuilding2 size={24} />}
      title={t("onboarding.firstOrganization.title")}
      description={t("onboarding.firstOrganization.description")}
      width={480}
    >
      <Stack spacing={1.5}>
        <TextField
          autoFocus
          fullWidth
          placeholder={t("org.menu.newOrganizationPrompt")}
          slotProps={{ htmlInput: { "aria-label": t("org.menu.newOrganizationPrompt") } }}
          value={organizationName}
          onChange={(event) => {
            setOrganizationName(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit();
            }
          }}
          disabled={isCreating}
        />
        {errorMessage ? (
          <Typography variant="caption" color="error">
            {errorMessage}
          </Typography>
        ) : null}
        <Button variant="contained" onClick={submit} disabled={!organizationName.trim() || isCreating}>
          {isCreating ? t("onboarding.firstOrganization.creating") : t("onboarding.firstOrganization.submit")}
        </Button>
      </Stack>
    </OnboardingLayout>
  );
}
