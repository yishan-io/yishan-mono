import { Box, Divider, Stack, Typography } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { sessionStore } from "@renderer/domains/session";
import { useProjects, useSelectableProjects, useVisibleProjects, workspaceStore } from "@renderer/domains/workspace";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectField } from "@renderer/ui/project/ProjectField";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateAutomation, useUpdateAutomation } from "../../hooks/useAutomations";
import { ActionFields } from "./ActionFields";
import { PromptFields } from "./PromptFields";
import { TriggerFields } from "./TriggerFields";
import { toCreateParams, toUpdateParams } from "./automationRequests";
import { isDraftComplete } from "./automationValidation";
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
  const allProjects = useProjects();
  const visibleProjects = useVisibleProjects();
  // A new automation goes to the selected project, unless that project is hidden.
  const isActiveProjectHidden = allProjects.some((project) => project.id === activeProjectId && project.hidden);
  const form = useAutomationForm(automation, isActiveProjectHidden ? "" : activeProjectId);
  const { draft, initial, update, timeoutMinutes } = form;
  const projectId = draft.projectId || visibleProjects[0]?.id || "";
  // An automation being edited keeps showing its project, hidden or not.
  const projects = useSelectableProjects(projectId);
  const createMutation = useCreateAutomation();
  const updateMutation = useUpdateAutomation(automation?.id ?? "");
  const { isPending, error } = automation ? updateMutation : createMutation;

  const canSubmit = isDraftComplete(draft, projectId) && Boolean(automation || daemonId);
  const handleSubmit = () => {
    // The timeout only matters to a run-agent action; the other actions send none.
    const timeout = timeoutMinutes ?? 1;
    if (automation) {
      updateMutation.mutate(toUpdateParams(draft, initial, timeout), { onSuccess: onClose });
      return;
    }
    // Automations always run on this machine.
    const params = daemonId ? toCreateParams(draft, projectId, daemonId, timeout) : null;
    if (params) createMutation.mutate(params, { onSuccess: onClose });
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
          <ActionFields form={form} disabled={isPending} />
          <Divider />
          <Typography variant="overline" sx={{ color: "text.disabled" }}>
            {t("automation.form.triggerSection")}
          </Typography>
          <TriggerFields form={form} projectId={projectId} disabled={isPending} />
        </Stack>
      </Box>
    </FormDialog>
  );
}
