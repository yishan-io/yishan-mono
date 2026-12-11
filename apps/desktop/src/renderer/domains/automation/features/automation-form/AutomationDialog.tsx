import { Box, Divider, Stack, Typography } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { sessionStore } from "@renderer/domains/session";
import { useProjects, workspaceStore } from "@renderer/domains/workspace";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectField } from "@renderer/ui/project/ProjectField";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateAutomation, useUpdateAutomation } from "../../hooks/useAutomations";
import { AgentFields } from "./AgentFields";
import { PromptFields } from "./PromptFields";
import { TriggerFields } from "./TriggerFields";
import { toCreateParams, toUpdateParams } from "./automationDraft";
import { useAutomationForm } from "./useAutomationForm";

const formGridSx = { display: "grid", gridTemplateColumns: { xs: "1fr", md: "1.6fr 1fr" }, columnGap: 3, rowGap: 2 };

type Props = {
  /** The automation to edit; absent creates a new one. */
  automation?: Automation;
  open: boolean;
  onClose: () => void;
};

/** Creates an automation or edits `automation`. Each opening starts from a fresh draft. */
export function AutomationDialog(props: Props) {
  const { open } = props;
  const [session, setSession] = useState({ open, id: 0 });
  if (session.open !== open) setSession({ open, id: open ? session.id + 1 : session.id });
  useDialogRegistration(open);

  return <AutomationDialogForm key={session.id} {...props} />;
}

function AutomationDialogForm({ automation, open, onClose }: Props) {
  const { t } = useTranslation();
  const daemonId = sessionStore((state) => state.daemonId);
  const activeProjectId = workspaceStore((state) => state.activeProjectId);
  const projects = useProjects();
  // A new automation goes to the selected project.
  const form = useAutomationForm(automation, activeProjectId);
  const { draft, update, timeoutMinutes } = form;
  const projectId = draft.projectId || projects[0]?.id || "";
  const createMutation = useCreateAutomation();
  const updateMutation = useUpdateAutomation(automation?.id ?? "");
  const { isPending, error } = automation ? updateMutation : createMutation;

  const canSubmit = Boolean(
    draft.name.trim() &&
      projectId &&
      draft.cronExpression.trim() &&
      draft.prompt.trim() &&
      timeoutMinutes !== null &&
      (automation || daemonId),
  );
  const handleSubmit = () => {
    if (timeoutMinutes === null) return;
    if (automation) {
      updateMutation.mutate(toUpdateParams(draft, timeoutMinutes), { onSuccess: onClose });
    } else if (daemonId) {
      // Automations always run on this machine.
      createMutation.mutate(toCreateParams(draft, projectId, daemonId, timeoutMinutes), { onSuccess: onClose });
    }
  };

  return (
    <FormDialog
      open={open}
      title={automation ? t("automation.edit.title") : t("automation.form.title")}
      error={error ? getErrorMessage(error) : null}
      submitLabel={automation ? t("automation.edit.save") : t("automation.form.submit")}
      canSubmit={canSubmit}
      busy={isPending}
      maxWidth="md"
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      <Box sx={formGridSx}>
        <PromptFields form={form} disabled={isPending} />
        <Stack spacing={2}>
          <FormField label={t("automation.form.project")}>
            {({ id }) => (
              <ProjectField
                id={id}
                disabled={isPending || Boolean(automation) || projects.length === 0}
                options={projects}
                value={projectId}
                onChange={(nextProjectId) => update({ projectId: nextProjectId ?? "" })}
              />
            )}
          </FormField>
          <AgentFields form={form} disabled={isPending} />
          <Divider />
          <Typography variant="overline" sx={{ color: "text.disabled" }}>
            {t("automation.form.triggerSection")}
          </Typography>
          <TriggerFields form={form} disabled={isPending} />
        </Stack>
      </Box>
    </FormDialog>
  );
}
