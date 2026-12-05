import { Box, LinearProgress, Typography } from "@mui/material";
import { voiceQueries } from "@renderer/domains/agent";
import { selectCloudOrganization, sessionStore, useQueryScope } from "@renderer/domains/session";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CreateOrganizationRow } from "./CreateOrganizationRow";

const PLAN_LABELS = {
  free: "Free",
  pro: "Pro",
  premium: "Premium",
} as const;

const FREE_PLAN_VOICE_USAGE = {
  quotaMinutes: 0,
  usedSeconds: 0,
  remainingSeconds: 0,
};

function formatVoiceUsageSeconds(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return remainingSeconds > 0 ? `${minutes}m ${remainingSeconds}s` : `${minutes}m`;
}

/** The cloud organization voice input counts against, with this month's voice usage. */
export function CloudOrganizationSection() {
  const { t } = useTranslation();
  const currentUser = sessionStore((state) => state.currentUser);
  const organization = sessionStore(selectCloudOrganization);
  const missingValue = t("settings.account.values.notAvailable");
  const role = organization?.members?.find((member) => member.userId === currentUser?.id)?.role;
  const usageQuery = useQuery(voiceQueries.usage(useQueryScope(), organization?.id));
  const voiceUsage = usageQuery.data ?? (organization?.plan === "free" ? FREE_PLAN_VOICE_USAGE : undefined);
  let usagePercent = 0;
  if (voiceUsage) {
    const quotaSeconds = voiceUsage.quotaMinutes * 60;
    usagePercent = quotaSeconds > 0 ? Math.min(100, Math.round((voiceUsage.usedSeconds / quotaSeconds) * 100)) : 0;
  }

  return (
    <>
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

      {organization ? (
        <Box>
          <SettingsSectionHeader
            title={t("settings.account.usage.title")}
            description={t("settings.account.usage.description")}
          />
          <SettingsCard>
            <SettingsRows>
              <SettingsControlRow
                title={t("settings.account.usage.voiceInput")}
                control={
                  <Box sx={{ width: 360, maxWidth: "56vw" }}>
                    <Typography
                      variant="caption"
                      sx={{ color: "text.secondary", display: "block", mb: 0.75, textAlign: "right" }}
                    >
                      {voiceUsage
                        ? t("settings.account.usage.summary", {
                            used: formatVoiceUsageSeconds(voiceUsage.usedSeconds),
                            total: t("settings.account.usage.minutes", { count: voiceUsage.quotaMinutes }),
                            percent: usagePercent,
                          })
                        : t(
                            usageQuery.isError
                              ? "settings.account.usage.loadError"
                              : "settings.account.usage.unavailable",
                          )}
                    </Typography>
                    <LinearProgress variant="determinate" value={usagePercent} sx={{ height: 8, borderRadius: 99 }} />
                  </Box>
                }
              />
            </SettingsRows>
          </SettingsCard>
        </Box>
      ) : null}
    </>
  );
}
