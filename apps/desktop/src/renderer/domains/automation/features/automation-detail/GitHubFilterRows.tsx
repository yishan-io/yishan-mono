import { Box, Typography } from "@mui/material";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { useGitHubReposQuery } from "../../hooks/useGitHubHooks";
import { githubFiltersOf } from "../../triggers/triggerRules";
import { repoBadge, repoOfProject } from "../github/repoState";
import { ChipsRow } from "./ChipsRow";
import { FieldRow } from "./FieldRow";

type Props = { automation: Automation };

/** The repository whose events start an automation, with the state of its webhook, and the filters of the trigger. */
export function GitHubFilterRows({ automation: { projectId, trigger } }: Props) {
  const { t } = useTranslation();
  const repo = repoOfProject(useGitHubReposQuery().data, projectId);
  // A repository whose webhook is off starts nothing, so say that here too.
  const badge = repo
    ? (repoBadge(repo) ?? { tone: "warning" as const, labelKey: "settings.eventSources.github.state.off" })
    : undefined;

  return (
    <>
      <FieldRow label={t("automation.detail.fields.repository")}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2">{repo?.repo ?? "—"}</Typography>
          {badge ? <StatusBadge tone={badge.tone} label={t(badge.labelKey)} /> : null}
        </Box>
      </FieldRow>
      {githubFiltersOf(trigger.type).map((filter) => (
        <ChipsRow
          key={filter}
          label={t(`automation.form.githubFilter.${filter}`)}
          values={trigger.filters?.[filter] ?? []}
          emptyLabel={t("automation.form.githubFilter.any")}
        />
      ))}
    </>
  );
}
