import { Alert, Stack } from "@mui/material";
import { AGENT_LIMITS_PROJECT_PARAM } from "@renderer/app/contracts/agentLimits";
import { usePreference } from "@renderer/domains/preferences";
import { useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { sandboxPreference } from "../../queries/sandboxPreference";
import { sandboxQueries } from "../../queries/sandboxQueries";
import { DefaultLimits } from "./DefaultLimits";
import { ProjectLimitsDetail } from "./ProjectLimitsDetail";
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
  const detailRef = useRef<HTMLDivElement>(null);

  // A link from a chat or a project opens on that project, below the default. Not smooth: the lists below reload for
  // the project, and the page's height change would stop a smooth scroll short.
  useEffect(() => {
    if (projectId) detailRef.current?.scrollIntoView?.({ block: "start" });
  }, [projectId]);

  const selectProject = (next: string | null) =>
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
      <DefaultLimits settings={settings} supported={status.supported} />
      <ProjectOverrides settings={settings} selectedId={projectId} onSelect={selectProject} />
      {projectId ? (
        <div ref={detailRef}>
          <ProjectLimitsDetail
            projectId={projectId}
            settings={settings}
            supported={status.supported}
            onClose={() => selectProject(null)}
          />
        </div>
      ) : null}
      <SandboxWriteList projectId={projectId} />
      <SandboxDomainList projectId={projectId} />
    </Stack>
  );
}
