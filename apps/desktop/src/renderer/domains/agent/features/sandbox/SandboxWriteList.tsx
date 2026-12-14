import { Box, Button, Stack, Tooltip } from "@mui/material";
import { usePreference } from "@renderer/domains/preferences";
import { useQueryScope } from "@renderer/domains/session";
import { useWorkspaces } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { formatTimeAgo } from "@renderer/ui/common/formatTimeAgo";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { SandboxWrite } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { allowSandboxFolder, clearSandboxWrites } from "../../mutations/sandboxMutations";
import { isFolderAllowed, sandboxPreference } from "../../queries/sandboxPreference";
import { sandboxQueries } from "../../queries/sandboxQueries";

/** What Claude Code wrote, or tried to write, outside the allowed folders; the latest first. */
export function SandboxWriteList({ projectId }: { projectId: string | null }) {
  const { t } = useTranslation();
  const {
    data: writes,
    error,
    refetch,
  } = useQuery(sandboxQueries.writes(useQueryScope(), projectId), rendererQueryClient);
  const clear = useMutation({ mutationFn: () => clearSandboxWrites(projectId) }, rendererQueryClient);

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.sandbox.writes.title")}
        description={t("settings.sandbox.writes.description")}
        action={
          writes?.length ? (
            <Button size="small" disabled={clear.isPending} onClick={() => clear.mutate()}>
              {t("settings.sandbox.writes.clear")}
            </Button>
          ) : undefined
        }
      />
      {error ? <ErrorRetryAlert message={error.message} onRetry={() => void refetch()} /> : null}
      {writes ? (
        <SettingsCard>
          {writes.length === 0 ? (
            <EmptyListText>{t("settings.sandbox.writes.empty")}</EmptyListText>
          ) : (
            <SettingsRows>
              {writes.map((write) => (
                <SandboxWriteRow
                  key={[write.sessionId, write.folder, write.program, write.blocked].join("\n")}
                  write={write}
                />
              ))}
            </SettingsRows>
          )}
        </SettingsCard>
      ) : null}
    </Box>
  );
}

function SandboxWriteRow({ write }: { write: SandboxWrite }) {
  const { t } = useTranslation();
  const source = useWriteSource(write);
  const settings = usePreference(sandboxPreference);
  const allowed = settings ? isFolderAllowed(settings, write.projectId, write.folder) : false;
  return (
    <SettingsControlRow
      title={
        <Tooltip title={write.path} describeChild>
          <span>{write.path}</span>
        </Tooltip>
      }
      description={[
        write.program,
        source,
        t("settings.sandbox.writes.count", { count: write.count }),
        formatTimeAgo(write.lastAt, t),
      ].join(" · ")}
      control={
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <StatusBadge
            tone={write.blocked ? "warning" : "neutral"}
            label={t(write.blocked ? "settings.sandbox.writes.blocked" : "settings.sandbox.writes.recorded")}
          />
          {write.canAllow ? (
            <Tooltip title={t("settings.sandbox.writes.allowHint", { folder: write.folder })} describeChild>
              <span>
                <Button
                  size="small"
                  disabled={allowed}
                  onClick={() => void allowSandboxFolder(write.projectId || null, write.folder)}
                >
                  {t(allowed ? "settings.sandbox.writes.allowed" : "settings.sandbox.writes.allow")}
                </Button>
              </span>
            </Tooltip>
          ) : null}
        </Stack>
      }
    />
  );
}

/** Names the chat by its workspace, and a run by its automation. */
function useWriteSource({ ownerKind, title, workspaceId }: SandboxWrite): string {
  const { t } = useTranslation();
  const workspace = useWorkspaces().find(({ id }) => id === workspaceId);
  if (ownerKind === "run") return t("settings.sandbox.writes.run", { name: title });
  return workspace
    ? t("settings.sandbox.writes.chat", { workspace: workspace.name })
    : t("settings.sandbox.writes.closedChat");
}
