import { Box, Typography } from "@mui/material";
import { selectCloudOrganization, sessionStore } from "@renderer/domains/session";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { CreateOrganizationRow } from "./CreateOrganizationRow";

const PLAN_LABELS = {
  free: "Free",
  pro: "Pro",
  premium: "Premium",
} as const;

/** The account's cloud organization: name, plan and the user's role. */
export function CloudOrganizationSection() {
  const { t } = useTranslation();
  const currentUser = sessionStore((state) => state.currentUser);
  const organization = sessionStore(selectCloudOrganization);
  const missingValue = t("settings.account.values.notAvailable");
  const role = organization?.members?.find((member) => member.userId === currentUser?.id)?.role;

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.account.organization.title")}
        description={t("settings.account.organization.description")}
      />
      <SettingsCard>
        {organization ? (
          <SettingsRows>
            <SettingsControlRow
              title={t("settings.account.fields.organization")}
              control={<Typography variant="body2">{organization.name || missingValue}</Typography>}
            />
            <SettingsControlRow
              title={t("settings.account.fields.plan")}
              control={
                <Typography variant="body2">
                  {organization.plan ? PLAN_LABELS[organization.plan] : missingValue}
                </Typography>
              }
            />
            <SettingsControlRow
              title={t("settings.account.fields.role")}
              control={<Typography variant="body2">{role || missingValue}</Typography>}
            />
          </SettingsRows>
        ) : (
          <CreateOrganizationRow />
        )}
      </SettingsCard>
    </Box>
  );
}
