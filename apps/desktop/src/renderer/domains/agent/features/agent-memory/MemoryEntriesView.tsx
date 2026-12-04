import { Box, Button, FormControlLabel, MenuItem, Stack, Switch, Tab, Tabs } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { useProjects } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCompactSelect } from "@renderer/ui/settings/SettingsCompactSelect";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPlus } from "react-icons/lu";
import { type MemoryTarget, memoryQueries, memoryTargetKey, memoryTargetParams } from "../../queries/memoryQueries";
import { MemoryEntryDialog, type MemoryEntryDraft } from "./MemoryEntryDialog";
import { MemoryEntryList } from "./MemoryEntryList";
import { MemoryHistoryList } from "./MemoryHistoryList";

const NEW_ENTRY: MemoryEntryDraft = { slug: "", type: "decision", title: "", body: "", pinned: false };

/** Encodes a target as a select value: "user", or "project:<id>" / "org:<id>". */
function targetValue(target: MemoryTarget): string {
  return target.scope === "user" ? "user" : `${target.scope}:${target.projectId}`;
}

function targetFromValue(value: string): MemoryTarget {
  const [scope, projectId = ""] = value.split(/:(.*)/s);
  return scope === "project" || scope === "org" ? { scope, projectId } : { scope: "user" };
}

/** Lists, edits and undoes the entries of one memory scope: the user's, the org's or a project's. */
export function MemoryEntriesView() {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  const projects = useProjects().filter((project) => project.contextEnabled);
  const [target, setTarget] = useState<MemoryTarget>({ scope: "user" });
  const [tab, setTab] = useState<"entries" | "history">("entries");
  const [includeSuperseded, setIncludeSuperseded] = useState(false);
  const [editing, setEditing] = useState<MemoryEntryDraft | null>(null);
  const entries = useQuery(memoryQueries.entries(scope, target, includeSuperseded));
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
  const firstProject = projects[0];

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.memory.entries.title")}
        description={t("settings.memory.entries.description")}
      />
      <SettingsCard>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", pt: 1 }}>
          <SettingsCompactSelect
            width={260}
            value={targetValue(target)}
            onChange={(event) => setTarget(targetFromValue(event.target.value))}
            inputProps={{ "aria-label": t("settings.memory.entries.scope") }}
          >
            <MenuItem value="user">{t("settings.memory.entries.scopes.user")}</MenuItem>
            {firstProject ? (
              <MenuItem value={`org:${firstProject.id}`}>{t("settings.memory.entries.scopes.org")}</MenuItem>
            ) : null}
            {projects.map((project) => (
              <MenuItem key={project.id} value={`project:${project.id}`}>
                {project.name}
              </MenuItem>
            ))}
          </SettingsCompactSelect>
          <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ flex: 1, minHeight: 36 }}>
            <Tab value="entries" label={t("settings.memory.entries.tab")} sx={{ minHeight: 36 }} />
            <Tab value="history" label={t("settings.memory.history.tab")} sx={{ minHeight: 36 }} />
          </Tabs>
          {tab === "entries" ? (
            <>
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={includeSuperseded}
                    onChange={(_, checked) => setIncludeSuperseded(checked)}
                  />
                }
                label={t("settings.memory.entries.showSuperseded")}
              />
              <Button size="small" startIcon={<LuPlus />} onClick={() => setEditing(NEW_ENTRY)}>
                {t("settings.memory.entries.new")}
              </Button>
            </>
          ) : null}
        </Stack>
        {tab === "entries" ? (
          <MemoryEntryList entries={entries.data} error={entries.error} onOpen={setEditing} />
        ) : (
          <MemoryHistoryList target={target} />
        )}
      </SettingsCard>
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
