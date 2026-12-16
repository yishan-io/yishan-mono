import { Box, Button } from "@mui/material";
import { useVisibleProjects } from "@renderer/domains/workspace";
import { AddButton } from "@renderer/ui/common/AddButton";
import { ProjectLabel } from "@renderer/ui/project/ProjectLabel";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { overridingProjectIds, type SandboxSettings } from "../../queries/sandboxPreference";
import { summarizeLimits } from "./limitsSummary";

type Props = {
  settings: SandboxSettings;
  onEditDefault: () => void;
  onEdit: (projectId: string) => void;
  onSetUp: () => void;
};

/** The project default, then the projects that differ from it with what each changes, and a way to set up another. */
export function ProjectOverrides({ settings, onEditDefault, onEdit, onSetUp }: Props) {
  const { t } = useTranslation();
  const projects = useVisibleProjects();
  const ids = overridingProjectIds(settings);

  return (
    <Box data-testid="agent-limits-projects">
      <SettingsSectionHeader
        title={t("settings.agentLimits.projects.title")}
        description={t("settings.agentLimits.projects.description")}
        action={<AddButton label={t("settings.agentLimits.projects.setUp")} onClick={onSetUp} />}
      />
      <SettingsCard>
        <SettingsRows>
          <Box data-testid="agent-limits-default-card">
            <SettingsControlRow
              title={t("settings.agentLimits.default.title")}
              description={summarizeLimits(settings, t)}
              control={
                <Button size="small" onClick={onEditDefault}>
                  {t("settings.agentLimits.projects.edit")}
                </Button>
              }
            />
          </Box>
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
                description={summarizeLimits(settings.projects[id], t)}
                control={
                  <Button size="small" onClick={() => onEdit(id)}>
                    {t("settings.agentLimits.projects.edit")}
                  </Button>
                }
              />
            );
          })}
        </SettingsRows>
      </SettingsCard>
    </Box>
  );
}
