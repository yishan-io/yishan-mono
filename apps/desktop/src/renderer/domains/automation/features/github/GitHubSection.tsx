import { Box } from "@mui/material";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsTable } from "@renderer/ui/settings/SettingsTable";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { useGitHubReposQuery } from "../../hooks/useGitHubHooks";
import { GitHubRepoRow } from "./GitHubRepoRow";
import { GitHubSendersField } from "./GitHubSendersField";

const KEY = "settings.eventSources.github";

type Props = {
  /** False while a webhook cannot be added: it needs the account and the relay. */
  canInstall: boolean;
};

/** The GitHub repositories of the user's projects: which of them send their events here, and whose events count. */
export function GitHubSection({ canInstall }: Props) {
  const { t } = useTranslation();
  const query = useGitHubReposQuery();
  const repos = query.data ?? [];

  return (
    <Box>
      <SettingsSectionHeader title={t(`${KEY}.title`)} description={t(`${KEY}.description`)} />
      <SettingsCard>
        <SettingsTable
          columns={[t(`${KEY}.repo`), ""]}
          isLoading={query.isPending}
          error={query.error ? getErrorMessage(query.error) : null}
          isEmpty={repos.length === 0}
          emptyLabel={t(`${KEY}.empty`)}
        >
          {repos.map((repo) => (
            <GitHubRepoRow key={repo.repo} repo={repo} canInstall={canInstall} />
          ))}
        </SettingsTable>
        {repos.length > 0 ? (
          <Box sx={{ py: 1.5, borderTop: "1px solid", borderColor: "divider" }}>
            <GitHubSendersField />
          </Box>
        ) : null}
      </SettingsCard>
    </Box>
  );
}
