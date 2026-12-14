import { Alert, Box, MenuItem, Select } from "@mui/material";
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
import { useTranslation } from "react-i18next";
import { setSandboxMode } from "../../mutations/sandboxMutations";
import { SANDBOX_MODES, type SandboxMode, type SandboxPart, sandboxPreference } from "../../queries/sandboxPreference";
import { sandboxQueries } from "../../queries/sandboxQueries";

/** Stands for "as for all projects" in the mode menu, which needs a non-empty value. */
const INHERIT = "inherit";

/** Where each kind of limits has its texts. */
const TEXTS = { write: "settings.sandbox", network: "settings.networkLimits" } as const;

type Props = {
  part: SandboxPart;
  projectId: string | null;
  onProjectChange: (projectId: string | null) => void;
};

/** The top of a limits page: what it is about, the project it is for, and the mode. */
export function LimitsHeader({ part, projectId, onProjectChange }: Props) {
  const { t } = useTranslation();
  const projects = useVisibleProjects();
  const settings = usePreference(sandboxPreference);
  const status = useQuery(sandboxQueries.status(useQueryScope()), rendererQueryClient).data;
  if (!settings || !status) return null;

  const texts = TEXTS[part];
  const mode = projectId ? settings.projects[projectId]?.[part].mode : settings[part].mode;
  const effectiveMode = mode ?? settings[part].mode;

  return (
    <Box>
      <SettingsSectionHeader title={t(`${texts}.title`)} description={t(`${texts}.description`)} />
      {status.supported ? null : (
        <Alert severity="info" sx={{ mb: 1 }}>
          {t(`${texts}.unsupported`)}
        </Alert>
      )}
      <Box sx={{ maxWidth: 360, mb: 1 }}>
        <FormField label={t("settings.sandbox.project")}>
          {({ id }) => (
            <ProjectField id={id} options={projects} value={projectId} onChange={onProjectChange} clearable />
          )}
        </FormField>
      </Box>
      <SettingsCard>
        <SettingsControlRow
          title={t(`${texts}.mode.label`)}
          description={t(`${texts}.mode.descriptions.${effectiveMode}`)}
          control={
            <Select
              sx={{ width: 240, maxWidth: "100%" }}
              value={mode ?? INHERIT}
              disabled={!status.supported}
              onChange={({ target: { value } }) =>
                void setSandboxMode(projectId, part, value === INHERIT ? undefined : (value as SandboxMode))
              }
              slotProps={{ input: { "aria-label": t(`${texts}.mode.label`) } }}
            >
              {projectId ? (
                <MenuItem value={INHERIT}>
                  {t("settings.sandbox.mode.inherit", {
                    mode: t(`settings.sandbox.mode.options.${settings[part].mode}`),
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
        <Alert severity={part === "network" && effectiveMode === "record" ? "info" : "warning"} sx={{ mt: 1 }}>
          {t(part === "write" ? "settings.sandbox.nestedWarning" : `settings.networkLimits.notes.${effectiveMode}`)}
        </Alert>
      )}
    </Box>
  );
}
