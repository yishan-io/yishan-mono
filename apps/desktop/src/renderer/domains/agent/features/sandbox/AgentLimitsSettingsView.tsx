import { Alert, Stack } from "@mui/material";
import { AGENT_LIMITS_PROJECT_PARAM } from "@renderer/app/contracts/agentLimits";
import { usePreference } from "@renderer/domains/preferences";
import { useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { sandboxPreference } from "../../queries/sandboxPreference";
import { sandboxQueries } from "../../queries/sandboxQueries";
import { DefaultLimitsCard, DefaultLimitsDialog } from "./DefaultLimits";
import { ProjectLimitsDialog } from "./ProjectLimitsDialog";
import { ProjectOverrides } from "./ProjectOverrides";
import { SandboxDomainList } from "./SandboxDomainList";
import { SandboxWriteList } from "./SandboxWriteList";

/**
 * The Agent limits page: where agents may write and which domains they may reach, as a default for all projects and
 * the projects that change it, and what agents did outside the limits.
 */
export function AgentLimitsSettingsView() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get(AGENT_LIMITS_PROJECT_PARAM) || null;
  const settings = usePreference(sandboxPreference);
  const status = useQuery(sandboxQueries.status(useQueryScope()), rendererQueryClient).data;
  const [isSettingUp, setIsSettingUp] = useState(false);
  const [isEditingDefault, setIsEditingDefault] = useState(false);

  // The project being edited is in the link, so a chat or a project's settings can open its dialog.
  const editProject = (next: string | null) =>
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        if (next) params.set(AGENT_LIMITS_PROJECT_PARAM, next);
        else params.delete(AGENT_LIMITS_PROJECT_PARAM);
        return params;
      },
      { replace: true },
    );

  if (!settings || !status) return null;
  return (
    <Stack spacing={3} data-testid="agent-limits-settings-panel">
      <Stack spacing={1}>
        <SettingsSectionHeader
          title={t("settings.agentLimits.title")}
          description={t("settings.agentLimits.description")}
        />
        {status.supported ? null : <Alert severity="info">{t("settings.agentLimits.unsupported")}</Alert>}
      </Stack>
      <DefaultLimitsCard settings={settings} onEdit={() => setIsEditingDefault(true)} />
      <ProjectOverrides settings={settings} onEdit={editProject} onSetUp={() => setIsSettingUp(true)} />
      <Stack spacing={2}>
        <SettingsSectionHeader
          title={t("settings.agentLimits.outside.title")}
          description={t("settings.agentLimits.outside.description")}
        />
        <SandboxWriteList projectId={null} />
        <SandboxDomainList projectId={null} />
      </Stack>
      {isEditingDefault ? (
        <DefaultLimitsDialog
          settings={settings}
          supported={status.supported}
          onClose={() => setIsEditingDefault(false)}
        />
      ) : null}
      {projectId || isSettingUp ? (
        <ProjectLimitsDialog
          projectId={projectId}
          settings={settings}
          supported={status.supported}
          onClose={() => {
            setIsSettingUp(false);
            editProject(null);
          }}
        />
      ) : null}
    </Stack>
  );
}
