import { Alert, Box, MenuItem, Select, Stack } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { useProjects } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { AddButton } from "@renderer/ui/common/AddButton";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FolderView } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type MemoryTarget, memoryQueries, memoryTargetParams } from "../../queries/memoryQueries";
import { MemoryFolderList } from "./MemoryFolderList";

/** Whether a folder is linked to target. */
function isLinkedTo(folder: FolderView, target: MemoryTarget): boolean {
  return target.scope === "user"
    ? folder.scope === "user"
    : folder.scope === "project" && folder.projectId === target.projectId;
}

/**
 * Links markdown folders outside Yishan, such as an Obsidian vault, to the user's memory or a project's. Agents search
 * and read their notes; Yishan never writes to them.
 */
export function MemoryFoldersView() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const foldersQuery = memoryQueries.folders(useQueryScope());
  const folders = useQuery(foldersQuery);
  const projects = useProjects();
  const [target, setTarget] = useState<MemoryTarget>({ scope: "user" });
  const linked = folders.data?.filter((folder) => isLinkedTo(folder, target));
  const save = useMutation({
    networkMode: "always",
    mutationFn: (paths: string[]) => daemonClient.call("memory.setFolders", { ...memoryTargetParams(target), paths }),
    onSuccess: (result) => queryClient.setQueryData(foldersQuery.queryKey, result.folders),
  });
  const paths = (linked ?? []).map((folder) => folder.path);

  const link = async () => {
    const picked = await getDesktopHostBridge().window.pickFolder({});
    if (picked && !paths.includes(picked)) {
      save.mutate([...paths, picked]);
    }
  };

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.memory.folders.title")}
        description={t("settings.memory.folders.description")}
        action={<AddButton label={t("settings.memory.folders.add")} disabled={save.isPending} onClick={link} />}
      />
      <SettingsCard>
        <Stack direction="row" sx={{ pt: 1, pb: 1 }}>
          <Select
            sx={{ width: 180 }}
            value={target.scope === "user" ? "user" : target.projectId}
            onChange={(event) =>
              setTarget(
                event.target.value === "user" ? { scope: "user" } : { scope: "project", projectId: event.target.value },
              )
            }
            inputProps={{ "aria-label": t("settings.memory.folders.scope") }}
          >
            <MenuItem value="user">{t("settings.memory.entries.scopes.user")}</MenuItem>
            {projects.map((project) => (
              <MenuItem key={project.id} value={project.id}>
                {project.name}
              </MenuItem>
            ))}
          </Select>
        </Stack>
        <MemoryFolderList
          folders={linked}
          error={folders.error}
          disabled={save.isPending}
          onRemove={(path) => save.mutate(paths.filter((item) => item !== path))}
        />
        {save.error ? (
          <Alert severity="error" sx={{ my: 1 }}>
            {getErrorMessage(save.error)}
          </Alert>
        ) : null}
      </SettingsCard>
    </Box>
  );
}
