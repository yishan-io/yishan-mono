import { Button, Stack } from "@mui/material";
import { useVisibleProjects } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { ProjectLabel } from "@renderer/ui/project/ProjectLabel";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { resetProjectLimits } from "../../mutations/sandboxMutations";
import { type SandboxSettings, networkModeOf, overridesDefault, writeModeOf } from "../../queries/sandboxPreference";
import { AllowedDomains } from "./AllowedDomains";
import { AllowedFolders } from "./AllowedFolders";
import { LimitsModeRow, LimitsNote } from "./LimitsModeRow";

type Props = {
  projectId: string;
  settings: SandboxSettings;
  supported: boolean;
  onClose: () => void;
};

/** One project's limits: each mode and entry its own or the default's, and a way back to the default. */
export function ProjectLimitsDetail({ projectId, settings, supported, onClose }: Props) {
  const { t } = useTranslation();
  const project = useVisibleProjects().find(({ id }) => id === projectId);
  const limits = settings.projects[projectId];
  const reset = useMutation({ mutationFn: () => resetProjectLimits(projectId) }, rendererQueryClient);
  const writeMode = writeModeOf(settings, projectId);
  const networkMode = networkModeOf(settings, projectId);

  return (
    <Stack spacing={2} data-testid="agent-limits-project">
      <Stack spacing={1}>
        <SettingsSectionHeader
          title={
            project ? (
              <ProjectLabel name={project.name} icon={project.icon} color={project.color} />
            ) : (
              t("settings.agentLimits.projects.unknown")
            )
          }
          description={t("settings.agentLimits.project.description")}
          action={
            <Stack direction="row" spacing={1}>
              <Button
                size="small"
                disabled={!limits || !overridesDefault(limits) || reset.isPending}
                onClick={() => reset.mutate()}
              >
                {t("settings.agentLimits.project.reset")}
              </Button>
              <Button size="small" onClick={onClose}>
                {t("settings.agentLimits.project.close")}
              </Button>
            </Stack>
          }
        />
        {reset.error ? <ErrorRetryAlert message={reset.error.message} onRetry={() => reset.mutate()} /> : null}
        <SettingsCard>
          <SettingsRows>
            <LimitsModeRow part="write" settings={settings} projectId={projectId} disabled={!supported} />
            <LimitsModeRow part="network" settings={settings} projectId={projectId} disabled={!supported} />
          </SettingsRows>
        </SettingsCard>
        {/* The default's notes are shown above; only a mode with other notes repeats them. The write note is one. */}
        {settings.write.mode === "off" ? <LimitsNote part="write" mode={writeMode} /> : null}
        {networkMode === settings.network.mode ? null : <LimitsNote part="network" mode={networkMode} />}
      </Stack>
      <AllowedFolders projectId={projectId} />
      <AllowedDomains projectId={projectId} />
    </Stack>
  );
}
