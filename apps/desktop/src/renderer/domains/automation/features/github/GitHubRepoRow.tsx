import { Button, CircularProgress, Switch, TableRow } from "@mui/material";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { SettingsActionsCell, SettingsItemCell } from "@renderer/ui/settings/SettingsTable";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { GitHubHookRepo } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { useAutomationsQuery } from "../../hooks/useAutomations";
import { useSetGitHubHook } from "../../hooks/useGitHubHooks";
import { isHookOn, repoBadge } from "./repoState";

const KEY = "settings.eventSources.github";

type Props = {
  repo: GitHubHookRepo;
  /** False while a webhook cannot be added; one that is there can still be removed. */
  canInstall: boolean;
};

/** One repository: whether GitHub sends its events here, what is wrong with that, and the automations they start. */
export function GitHubRepoRow({ repo, canInstall }: Props) {
  const { t } = useTranslation();
  const setHook = useSetGitHubHook(repo.repo);
  const automations = useAutomationsQuery().data ?? [];
  const started = automations.filter(
    ({ trigger, projectId }) => trigger.source === "github" && repo.projectIds.includes(projectId),
  );
  const isOn = isHookOn(repo);
  const badge = repoBadge(repo);

  return (
    <TableRow>
      <SettingsItemCell
        name={repo.repo}
        status={badge ? <StatusBadge tone={badge.tone} label={t(badge.labelKey)} /> : undefined}
        details={[
          setHook.error ? getErrorMessage(setHook.error) : repo.error,
          repo.projectIds.length === 0 ? t(`${KEY}.noProject`) : null,
          started.length > 0 ? t(`${KEY}.starts`, { names: started.map(({ name }) => name).join(", ") }) : null,
        ]}
      />
      <SettingsActionsCell>
        {setHook.isPending ? <CircularProgress size={16} sx={{ alignSelf: "center" }} /> : null}
        {repo.state === "failing" && repo.projectIds.length > 0 ? (
          <Button
            size="small"
            sx={{ whiteSpace: "nowrap" }}
            disabled={setHook.isPending || !canInstall}
            onClick={() => setHook.mutate(true)}
          >
            {t(`${KEY}.installAgain`)}
          </Button>
        ) : null}
        <Switch
          checked={setHook.isPending ? setHook.variables : isOn}
          disabled={setHook.isPending || (!isOn && !canInstall)}
          onChange={(_event, checked) => setHook.mutate(checked)}
          slotProps={{ input: { "aria-label": repo.repo, role: "switch" } }}
        />
      </SettingsActionsCell>
    </TableRow>
  );
}
