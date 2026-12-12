import { MenuItem, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import type { AutomationTriggerType } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import type { IconType } from "react-icons";
import { LuCalendarClock, LuGithub, LuWebhook } from "react-icons/lu";
import { useTriggerTypesQuery } from "../../hooks/useAutomations";
import { useGitHubReposQuery } from "../../hooks/useGitHubHooks";
import { SOURCE_LABEL_KEYS, TRIGGER_CHOICES, type TriggerSource, isKnownTrigger } from "../../triggers/triggerRules";
import { repoOfProject } from "../github/repoState";
import { GitHubFields } from "./GitHubFields";
import { ScheduleFields } from "./ScheduleFields";
import { WebhookFields } from "./WebhookFields";
import { type CatchUp, triggerChange } from "./automationDraft";
import type { AutomationForm } from "./useAutomationForm";

type Props = {
  form: AutomationForm;
  /** The project the automation is for; only one on GitHub can have a GitHub trigger. */
  projectId: string;
  disabled: boolean;
};

const TRIGGER_ICONS: Record<TriggerSource, IconType> = {
  schedule: LuCalendarClock,
  webhook: LuWebhook,
  github: LuGithub,
};

const CATCH_UP_OPTIONS: { value: CatchUp; labelKey: string }[] = [
  { value: "none", labelKey: "automation.form.catchUp.none" },
  { value: "latest", labelKey: "automation.form.catchUp.latest" },
];

/** The triggers to offer: those the daemon lists when it lists any, else all the form knows. */
function offeredTriggers(catalog: AutomationTriggerType[] | undefined, isOnGitHub: boolean) {
  const choices = TRIGGER_CHOICES.filter((choice) => choice.source !== "github" || isOnGitHub);
  if (!catalog || catalog.length === 0) return choices;
  return choices.filter((choice) => catalog.some((type) => type.type === choice.type));
}

/** What starts the automation: the trigger's source, then its settings. */
export function TriggerFields({ form, projectId, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update, isEdit } = form;
  const catalog = useTriggerTypesQuery().data;
  const repos = useGitHubReposQuery().data;
  const known = isKnownTrigger(draft.triggerSource, draft.triggerType);
  // A chosen GitHub trigger stays in view when another project is picked; its fields say what is wrong.
  const isOnGitHub = draft.triggerSource === "github" || repoOfProject(repos, projectId) !== undefined;
  const offered = offeredTriggers(catalog, isOnGitHub);

  return (
    <>
      {known ? (
        <ToggleButtonGroup
          fullWidth
          exclusive
          size="small"
          aria-label={t("automation.form.trigger")}
          // An automation keeps its kind of trigger. With one trigger to offer, it is shown, not editable.
          disabled={disabled || isEdit || offered.length < 2}
          value={draft.triggerSource}
          onChange={(_event, source: string | null) => {
            const choice = TRIGGER_CHOICES.find((item) => item.source === source);
            if (choice) update(triggerChange(draft, choice));
          }}
          sx={{ "& .MuiToggleButton-root": { gap: 1 } }}
        >
          {offered.map(({ source }) => {
            const Icon = TRIGGER_ICONS[source];
            return (
              <ToggleButton key={source} value={source}>
                <Icon size={14} />
                {t(SOURCE_LABEL_KEYS[source])}
              </ToggleButton>
            );
          })}
        </ToggleButtonGroup>
      ) : (
        <Typography variant="body2">
          {t("automation.trigger.unsupported", { name: draft.triggerType || draft.triggerSource })}
        </Typography>
      )}
      {draft.triggerSource === "schedule" ? <ScheduleTriggerFields form={form} disabled={disabled} /> : null}
      {draft.triggerSource === "webhook" ? <WebhookFields form={form} disabled={disabled} /> : null}
      {known && draft.triggerSource === "github" ? (
        <GitHubFields form={form} projectId={projectId} disabled={disabled} />
      ) : null}
      {known ? null : (
        <Typography variant="caption" color="textSecondary">
          {t("automation.form.unsupportedTrigger")}
        </Typography>
      )}
    </>
  );
}

/** A schedule: when it fires, and what happens to the occurrences it missed. */
function ScheduleTriggerFields({ form, disabled }: Omit<Props, "projectId">) {
  const { t } = useTranslation();
  const { draft, update } = form;
  return (
    <>
      <ScheduleFields form={form} disabled={disabled} />
      <FormField label={t("automation.form.catchUpLabel")}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            disabled={disabled}
            value={draft.catchUp}
            onChange={(event) => update({ catchUp: event.target.value as CatchUp })}
            slotProps={{ select: { labelId } }}
          >
            {CATCH_UP_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {t(option.labelKey)}
              </MenuItem>
            ))}
          </TextField>
        )}
      </FormField>
    </>
  );
}
