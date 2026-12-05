import { Avatar, Box, Button, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { type SessionUser, loadSession, logout, sessionStore } from "@renderer/domains/session";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { CloudOrganizationSection } from "./CloudOrganizationSection";
import { CloudSignInCard } from "./CloudSignInCard";
import { RelayStatusRow } from "./RelayStatusRow";

/** Returns compact display initials for one user avatar fallback. */
function getUserInitials(user: SessionUser | null): string {
  const displayName = user?.name?.trim() || user?.email?.trim();
  if (!displayName) {
    return "U";
  }

  return displayName
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .map((segment) => segment[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Shows the optional cloud account: sign-in, or the profile, relay, organization and voice usage. */
export function AccountSettingsView() {
  const { t } = useTranslation();
  const status = sessionStore((state) => state.status);
  const currentUser = sessionStore((state) => state.currentUser);

  let content = <AccountLoading />;
  if (status === "signed-out" || status === "expired") content = <CloudSignInCard expired={status === "expired"} />;
  else if (status === "signed-in" && currentUser) {
    content = (
      <Stack spacing={2}>
        <AccountProfileCard user={currentUser} />
        <CloudOrganizationSection />
      </Stack>
    );
  }

  return (
    <Box>
      <SettingsSectionHeader title={t("settings.account.title")} description={t("settings.account.description")} />
      {content}
    </Box>
  );
}

/** Says the account is loading, with a retry for a load that failed. */
function AccountLoading() {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const retry = () => {
    setFailed(false);
    loadSession().catch(() => setFailed(true));
  };

  return (
    <SettingsCard>
      <Stack direction="row" spacing={1.5} sx={{ py: 1.5, alignItems: "center" }}>
        <Typography variant="body2" sx={{ color: "text.secondary", flex: 1 }}>
          {t(failed ? "settings.account.loadError" : "settings.account.loading")}
        </Typography>
        <Button size="small" onClick={retry}>
          {t("settings.account.retry")}
        </Button>
      </Stack>
    </SettingsCard>
  );
}

function AccountProfileCard({ user }: { user: SessionUser }) {
  const { t } = useTranslation();
  const missingValue = t("settings.account.values.notAvailable");
  const displayName = user.name?.trim() || user.email || missingValue;
  const avatarAlt = user.name?.trim() || user.email || t("settings.account.avatarAlt");

  return (
    <SettingsCard>
      <Stack spacing={2} sx={{ py: 1.5 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
          <Avatar
            src={user.avatarUrl ?? undefined}
            alt={avatarAlt}
            sx={{ width: 64, height: 64, fontSize: 22, bgcolor: "primary.main" }}
          >
            {getUserInitials(user)}
          </Avatar>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.25 }} noWrap>
              {displayName}
            </Typography>
            <Typography variant="body2" noWrap color="textSecondary">
              {user.email || missingValue}
            </Typography>
          </Box>
          <Button size="small" variant="outlined" onClick={() => void logout()}>
            {t("settings.account.signOut")}
          </Button>
        </Box>

        <SettingsRows>
          <SettingsControlRow
            title={t("settings.account.fields.name")}
            control={<Typography variant="body2">{user.name?.trim() || missingValue}</Typography>}
          />
          <SettingsControlRow
            title={t("settings.account.fields.email")}
            control={<Typography variant="body2">{user.email || missingValue}</Typography>}
          />
          <SettingsControlRow
            title={t("settings.account.fields.userId")}
            control={<Typography variant="body2">{user.id || missingValue}</Typography>}
          />
          <RelayStatusRow />
        </SettingsRows>
      </Stack>
    </SettingsCard>
  );
}
