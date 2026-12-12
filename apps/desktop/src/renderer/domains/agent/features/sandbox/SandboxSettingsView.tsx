import { Alert, Box, MenuItem, Select, Stack } from "@mui/material";
import { usePreference } from "@renderer/domains/preferences";
import { useQueryScope } from "@renderer/domains/session";
import { useVisibleProjects } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectField } from "@renderer/ui/project/ProjectField";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { updateSandboxWrites } from "../../mutations/sandboxMutations";
import { SANDBOX_MODES, type SandboxMode, sandboxPreference } from "../../queries/sandboxPreference";
import { sandboxQueries } from "../../queries/sandboxQueries";
import { AllowedFolders } from "./AllowedFolders";
import { SandboxWriteList } from "./SandboxWriteList";

/** Stands for "as for all projects" in the mode menu, which needs a non-empty value. */
const INHERIT = "inherit";

/** The Write limits page: where Claude Code may write, for all projects or one, and what it wrote elsewhere. */
export function SandboxSettingsView() {
  const { t } = useTranslation();
  const [projectId, setProjectId] = useState<string | null>(null);
  const projects = useVisibleProjects();
  const settings = usePreference(sandboxPreference);
  const status = useQuery(sandboxQueries.status(useQueryScope()), rendererQueryClient).data;
  if (!settings || !status) return null;

  const project = projectId ? settings.projects[projectId]?.write : undefined;
  const mode = projectId ? project?.mode : settings.write.mode;
  const effectiveMode = mode ?? settings.write.mode;

  return (
    <Stack spacing={2} data-testid="sandbox-settings-panel">
      <Box>
        <SettingsSectionHeader title={t("settings.sandbox.title")} description={t("settings.sandbox.description")} />
        {status.supported ? null : (
          <Alert severity="info" sx={{ mb: 1 }}>
            {t("settings.sandbox.unsupported")}
          </Alert>
        )}
        <Box sx={{ maxWidth: 360, mb: 1 }}>
          <FormField label={t("settings.sandbox.project")}>
            {({ id }) => (
              <ProjectField id={id} options={projects} value={projectId} onChange={setProjectId} clearable />
            )}
          </FormField>
        </Box>
        <SettingsCard>
          <SettingsControlRow
            title={t("settings.sandbox.mode.label")}
            description={t(`settings.sandbox.mode.descriptions.${effectiveMode}`)}
            control={
              <Select
                sx={{ width: 240, maxWidth: "100%" }}
                value={mode ?? INHERIT}
                disabled={!status.supported}
                onChange={({ target: { value } }) =>
                  void updateSandboxWrites(projectId, { mode: value === INHERIT ? undefined : (value as SandboxMode) })
                }
                slotProps={{ input: { "aria-label": t("settings.sandbox.mode.label") } }}
              >
                {projectId ? (
                  <MenuItem value={INHERIT}>
                    {t("settings.sandbox.mode.inherit", {
                      mode: t(`settings.sandbox.mode.options.${settings.write.mode}`),
                    })}
                  </MenuItem>
                ) : null}
                {SANDBOX_MODES.map((option) => (
                  <MenuItem key={option} value={option}>
                    {t(`settings.sandbox.mode.options.${option}`)}
                  </MenuItem>
                ))}
              </Select>
            }
          />
        </SettingsCard>
        {effectiveMode === "off" ? null : (
          <Alert severity="warning" sx={{ mt: 1 }}>
            {t("settings.sandbox.nestedWarning")}
          </Alert>
        )}
      </Box>
      <AllowedFolders
        projectId={projectId}
        folders={(projectId ? project?.folders : settings.write.folders) ?? []}
        inherited={projectId ? settings.write.folders : []}
      />
      <SandboxWriteList projectId={projectId} />
    </Stack>
  );
}
