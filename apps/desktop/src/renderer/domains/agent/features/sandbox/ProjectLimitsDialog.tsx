import { Box, Button, Stack, Typography } from "@mui/material";
import { useVisibleProjects } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectField } from "@renderer/ui/project/ProjectField";
import { ProjectLabel } from "@renderer/ui/project/ProjectLabel";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { resetProjectLimits } from "../../mutations/sandboxMutations";
import { type SandboxSettings, overridesDefault, overridingProjectIds } from "../../queries/sandboxPreference";
import { ProjectLimitsDetail } from "./ProjectLimitsDetail";

type Props = {
  /** The project to edit; null to pick one of those that follow the default, and set it up. */
  projectId: string | null;
  settings: SandboxSettings;
  supported: boolean;
  onClose: () => void;
};

/** Sets up or edits one project's write and network limits. Changes are saved at once. */
export function ProjectLimitsDialog({ projectId, settings, supported, onClose }: Props) {
  const { t } = useTranslation();
  const projects = useVisibleProjects();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const shownId = projectId ?? pickedId;
  const project = projects.find(({ id }) => id === shownId);
  const limits = shownId ? settings.projects[shownId] : undefined;
  const reset = useMutation({ mutationFn: (id: string) => resetProjectLimits(id) }, rendererQueryClient);

  // Picking another project would hide the one being set up; once it has limits of its own, the picker goes.
  const isPicking = projectId === null && !(limits && overridesDefault(limits));
  const overriding = overridingProjectIds(settings);

  return (
    <ContentDialog
      open
      size="md"
      title={
        projectId === null ? (
          t("settings.agentLimits.projects.setUp")
        ) : project ? (
          <ProjectLabel name={project.name} icon={project.icon} color={project.color} />
        ) : (
          t("settings.agentLimits.projects.unknown")
        )
      }
      actions={
        <Stack direction="row" sx={{ width: "100%", justifyContent: "space-between" }}>
          <Button
            disabled={!shownId || !limits || !overridesDefault(limits) || reset.isPending}
            onClick={() => shownId && reset.mutate(shownId)}
          >
            {t("settings.agentLimits.project.reset")}
          </Button>
          <Button variant="contained" color="primary" onClick={onClose}>
            {t("settings.agentLimits.project.done")}
          </Button>
        </Stack>
      }
      onClose={onClose}
    >
      <Stack spacing={2}>
        <Typography variant="caption" color="textSecondary">
          {t("settings.agentLimits.project.description")}
        </Typography>
        {isPicking ? (
          <Box sx={{ maxWidth: 360 }}>
            <FormField label={t("settings.agentLimits.projects.field")}>
              {({ id }) => (
                <ProjectField
                  id={id}
                  options={projects.filter((option) => !overriding.includes(option.id))}
                  value={pickedId}
                  onChange={setPickedId}
                />
              )}
            </FormField>
          </Box>
        ) : null}
        {reset.error ? (
          <ErrorRetryAlert message={reset.error.message} onRetry={() => shownId && reset.mutate(shownId)} />
        ) : null}
        {shownId ? <ProjectLimitsDetail projectId={shownId} settings={settings} supported={supported} /> : null}
      </Stack>
    </ContentDialog>
  );
}
