import { Button, Stack, Tooltip } from "@mui/material";
import { usePreference } from "@renderer/domains/preferences";
import { useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { formatTimeAgo } from "@renderer/ui/common/formatTimeAgo";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { useQuery } from "@tanstack/react-query";
import type { SandboxWrite } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { allowSandboxFolder, clearSandboxWrites } from "../../mutations/sandboxMutations";
import { isFolderAllowed, sandboxPreference } from "../../queries/sandboxPreference";
import { sandboxQueries } from "../../queries/sandboxQueries";
import { RecordedList } from "./RecordedList";
import { useOwnerName } from "./useOwnerName";

/** What agents wrote, or tried to write, outside the allowed folders; the latest first. */
export function SandboxWriteList({ projectId }: { projectId: string | null }) {
  const { t } = useTranslation();
  const {
    data: writes,
    error,
    refetch,
  } = useQuery(sandboxQueries.writes(useQueryScope(), projectId), rendererQueryClient);

  return (
    <RecordedList
      title={t("settings.sandbox.writes.title")}
      description={t("settings.sandbox.writes.description")}
      emptyText={t("settings.sandbox.writes.empty")}
      rows={writes?.map((write) => (
        <SandboxWriteRow key={[write.sessionId, write.folder, write.program, write.blocked].join("\n")} write={write} />
      ))}
      error={error}
      onRetry={() => void refetch()}
      onClear={() => clearSandboxWrites(projectId)}
    />
  );
}

function SandboxWriteRow({ write }: { write: SandboxWrite }) {
  const { t } = useTranslation();
  const source = useOwnerName(write);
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
        source,
        write.program,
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
