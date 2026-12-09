import { Box, FormControlLabel, IconButton, MenuItem, Select, Stack, Switch, Tooltip } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { isGitProject, useProjects } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { AddButton } from "@renderer/ui/common/AddButton";
import { SearchInput } from "@renderer/ui/common/SearchInput";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuHistory } from "react-icons/lu";
import { type MemoryTarget, memoryQueries, memoryTargetKey, memoryTargetParams } from "../../queries/memoryQueries";
import { MemoryEntryDialog, type MemoryEntryDraft } from "./MemoryEntryDialog";
import { MemoryEntryList } from "./MemoryEntryList";
import { MemoryHistoryDialog } from "./MemoryHistoryDialog";
import { filterMemoryEntries } from "./memoryEntryFilter";

const NEW_ENTRY: MemoryEntryDraft = { slug: "", type: "decision", title: "", body: "", pinned: false };

/** Encodes a target as a select value: "user" or "project:<id>". */
function targetValue(target: MemoryTarget): string {
  return target.scope === "user" ? "user" : `${target.scope}:${target.projectId}`;
}

function targetFromValue(value: string): MemoryTarget {
  const [scope, projectId = ""] = value.split(/:(.*)/s);
  return scope === "project" ? { scope, projectId } : { scope: "user" };
}

/** Lists, edits and undoes the entries of one memory scope: the user's or a project's. */
export function MemoryEntriesView() {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  // A folder project keeps project memory without a .my-context link, which it starts without.
  const projects = useProjects().filter((project) => project.contextEnabled || !isGitProject(project));
  const [target, setTarget] = useState<MemoryTarget>({ scope: "user" });
  const [isHistoryOpen, setHistoryOpen] = useState(false);
  const [includeSuperseded, setIncludeSuperseded] = useState(false);
  const [editing, setEditing] = useState<MemoryEntryDraft | null>(null);
  const [search, setSearch] = useState("");
  const scopeName =
    target.scope === "user"
      ? t("settings.memory.entries.scopes.user")
      : (projects.find((project) => project.id === target.projectId)?.name ?? "");
  const entries = useQuery(memoryQueries.entries(scope, target, includeSuperseded));
  const shownEntries = useMemo(
    () => (entries.data ? filterMemoryEntries(entries.data, search) : undefined),
    [entries.data, search],
  );
  const refresh = () => queryClient.invalidateQueries({ queryKey: memoryTargetKey(scope, target) });
  const close = () => {
    setEditing(null);
    save.reset();
    remove.reset();
  };
  const save = useMutation({
    networkMode: "always",
    mutationFn: ({ slug, type, title, body, pinned }: MemoryEntryDraft) =>
      daemonClient.call("memory.save", {
        ...memoryTargetParams(target),
        slug: slug || undefined,
        type,
        title,
        body,
        pinned,
      }),
    onSuccess: close,
    onSettled: refresh,
  });
  const remove = useMutation({
    networkMode: "always",
    mutationFn: (slug: string) => daemonClient.call("memory.delete", { ...memoryTargetParams(target), slug }),
    onSuccess: close,
    onSettled: refresh,
  });

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.memory.title")}
        description={t("settings.memory.description")}
        action={<AddButton label={t("settings.memory.entries.new")} onClick={() => setEditing(NEW_ENTRY)} />}
      />
      <SettingsCard>
        {/* One toolbar: whose memory, a search over it, and how much of it to show. */}
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", pt: 1, pb: 1 }}>
          <Select
            sx={{ width: 180, flexShrink: 0 }}
            value={targetValue(target)}
            onChange={(event) => setTarget(targetFromValue(event.target.value))}
            inputProps={{ "aria-label": t("settings.memory.entries.scope") }}
          >
            <MenuItem value="user">{t("settings.memory.entries.scopes.user")}</MenuItem>
            {projects.map((project) => (
              <MenuItem key={project.id} value={`project:${project.id}`}>
                {project.name}
              </MenuItem>
            ))}
          </Select>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <SearchInput
              value={search}
              placeholder={t("settings.memory.entries.search")}
              ariaLabel={t("settings.memory.entries.search")}
              onChange={setSearch}
            />
          </Box>
          <FormControlLabel
            sx={{ mr: 0, flexShrink: 0 }}
            slotProps={{ typography: { variant: "body2" } }}
            control={
              <Switch
                size="small"
                checked={includeSuperseded}
                onChange={(_, checked) => setIncludeSuperseded(checked)}
              />
            }
            label={t("settings.memory.entries.showSuperseded")}
          />
          <Tooltip title={t("settings.memory.history.open")}>
            <IconButton
              size="small"
              aria-label={t("settings.memory.history.open")}
              onClick={() => setHistoryOpen(true)}
            >
              <LuHistory size={16} />
            </IconButton>
          </Tooltip>
        </Stack>
        <MemoryEntryList
          entries={shownEntries}
          error={entries.error}
          searching={search.trim() !== ""}
          onOpen={setEditing}
        />
      </SettingsCard>
      {isHistoryOpen ? (
        <MemoryHistoryDialog target={target} scopeName={scopeName} onClose={() => setHistoryOpen(false)} />
      ) : null}
      {editing ? (
        <MemoryEntryDialog
          entry={editing}
          error={save.error ?? remove.error}
          pending={save.isPending || remove.isPending}
          onSave={(draft) => save.mutate(draft)}
          onDelete={editing.slug ? () => remove.mutate(editing.slug) : undefined}
          onClose={close}
        />
      ) : null}
    </Box>
  );
}
