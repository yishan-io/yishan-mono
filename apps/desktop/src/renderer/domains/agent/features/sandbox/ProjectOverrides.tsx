import { Box, Button, Stack } from "@mui/material";
import { useVisibleProjects } from "@renderer/domains/workspace";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectField } from "@renderer/ui/project/ProjectField";
import { ProjectLabel } from "@renderer/ui/project/ProjectLabel";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { type ProjectLimits, type SandboxSettings, overridingProjectIds } from "../../queries/sandboxPreference";

type Props = {
  settings: SandboxSettings;
  /** The project shown below the list, if any. */
  selectedId: string | null;
  onSelect: (projectId: string) => void;
};

/** The projects that differ from the default, each with what it changes, and a way to set up another one. */
export function ProjectOverrides({ settings, selectedId, onSelect }: Props) {
  const { t } = useTranslation();
  const projects = useVisibleProjects();
  const ids = overridingProjectIds(settings);

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.agentLimits.projects.title")}
        description={t("settings.agentLimits.projects.description")}
      />
      <Stack spacing={1}>
        <SettingsCard>
          {ids.length === 0 ? (
            <EmptyListText>{t("settings.agentLimits.projects.empty")}</EmptyListText>
          ) : (
            <SettingsRows>
              {ids.map((id) => {
                const project = projects.find((known) => known.id === id);
                return (
                  <SettingsControlRow
                    key={id}
                    title={
                      project ? (
                        <ProjectLabel name={project.name} icon={project.icon} color={project.color} />
                      ) : (
                        t("settings.agentLimits.projects.unknown")
                      )
                    }
                    description={summarize(settings.projects[id], t)}
                    control={
                      <Button size="small" disabled={id === selectedId} onClick={() => onSelect(id)}>
                        {t(
                          id === selectedId
                            ? "settings.agentLimits.projects.shown"
                            : "settings.agentLimits.projects.edit",
                        )}
                      </Button>
                    }
                  />
                );
              })}
            </SettingsRows>
          )}
        </SettingsCard>
        <Box sx={{ maxWidth: 360 }}>
          <FormField label={t("settings.agentLimits.projects.setUp")}>
            {({ id }) => (
              <ProjectField
                id={id}
                options={projects}
                value={selectedId}
                onChange={(projectId) => {
                  if (projectId) onSelect(projectId);
                }}
              />
            )}
          </FormField>
        </Box>
      </Stack>
    </Box>
  );
}

/** One line of what a project changes, such as "Writes: Block · 2 more folders". */
function summarize(project: ProjectLimits | undefined, t: TFunction): string {
  if (!project) return "";
  const modeName = (mode: string) => t(`settings.sandbox.mode.options.${mode}`);
  const parts: string[] = [];
  if (project.write.mode) parts.push(t("settings.agentLimits.summary.write", { mode: modeName(project.write.mode) }));
  if (project.write.folders.length > 0) {
    parts.push(t("settings.agentLimits.summary.folders", { count: project.write.folders.length }));
  }

  if (project.network.mode) {
    parts.push(t("settings.agentLimits.summary.network", { mode: modeName(project.network.mode) }));
  }

  if (project.network.domains.length > 0) {
    parts.push(t("settings.agentLimits.summary.domains", { count: project.network.domains.length }));
  }
  return parts.join(" · ");
}
