import { Alert, MenuItem, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { useGitHubReposQuery } from "../../hooks/useGitHubHooks";
import {
  GITHUB_TRIGGER_TYPES,
  MAX_FILTER_VALUE_LENGTH,
  MAX_REF_LENGTH,
  TRIGGER_LABEL_KEYS,
  githubFiltersOf,
} from "../../triggers/triggerRules";
import { isHookOn, repoOfProject } from "../github/repoState";
import { ValuesInput } from "../values/ValuesInput";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; projectId: string; disabled: boolean };

/** A GitHub trigger: the event of the project's repository, and the filters that event can have. */
export function GitHubFields({ form: { draft, update, isEdit }, projectId, disabled }: Props) {
  const { t } = useTranslation();
  const { data: repos, error } = useGitHubReposQuery();
  const repo = repoOfProject(repos, projectId);

  return (
    <>
      <FormField label={t("automation.form.githubEvent")} error={error ? getErrorMessage(error) : null}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            // An automation keeps its kind of trigger.
            disabled={disabled || isEdit}
            value={draft.triggerType}
            onChange={(event) => update({ triggerType: event.target.value })}
            slotProps={{ select: { labelId } }}
          >
            {GITHUB_TRIGGER_TYPES.map((type) => (
              <MenuItem key={type} value={type}>
                {t(TRIGGER_LABEL_KEYS[type] ?? "")}
              </MenuItem>
            ))}
          </TextField>
        )}
      </FormField>
      {repos && !repo ? <Alert severity="warning">{t("automation.form.githubNoRepo")}</Alert> : null}
      {repo && !isHookOn(repo) ? (
        <Alert severity="info">{t("automation.form.githubHookOff", { repo: repo.repo })}</Alert>
      ) : null}
      {githubFiltersOf(draft.triggerType).map((filter) => (
        <FormField
          key={filter}
          label={t(`automation.form.githubFilter.${filter}`)}
          help={t(`automation.form.githubFilter.${filter}Help`)}
        >
          {({ id }) => (
            <ValuesInput
              id={id}
              value={draft[filter]}
              disabled={disabled}
              placeholder={t("automation.form.githubFilter.any")}
              maxLength={filter === "branches" ? MAX_REF_LENGTH : MAX_FILTER_VALUE_LENGTH}
              onChange={(values) => update({ [filter]: values })}
            />
          )}
        </FormField>
      ))}
    </>
  );
}
