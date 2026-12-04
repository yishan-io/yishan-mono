import { Alert, Box, Stack } from "@mui/material";
import { ModelSelect, useModels } from "@renderer/domains/model";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import type { MemoryConfigResult } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { memoryQueries } from "../../queries/memoryQueries";
import { MemoryEntriesView } from "./MemoryEntriesView";

type MemoryConfig = Pick<MemoryConfigResult, "enabled" | "model">;

export function MemorySettingsView() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const configQuery = memoryQueries.config(useQueryScope());
  const { data, error: loadError } = useQuery(configQuery);
  const { error: modelsError } = useModels("ys");
  const save = useMutation({
    networkMode: "always",
    scope: { id: "memory-config" },
    mutationFn: (config: MemoryConfig) => daemonClient.call("memory.updateConfig", config),
    onSettled: () => queryClient.invalidateQueries({ queryKey: configQuery.queryKey }),
  });

  // A change shows at once, and goes back to what the daemon has when it could not be saved.
  const config = save.isPending ? save.variables : data;
  const error = save.error ?? loadError;

  return (
    <Stack spacing={2} data-testid="memory-settings-panel">
      <Box>
        <SettingsSectionHeader title={t("settings.memory.title")} description={t("settings.memory.description")} />
        <SettingsCard>
          <SettingsRows>
            <SettingsToggleRow
              title={t("settings.memory.summarizer.enabled.label")}
              description={t("settings.memory.summarizer.enabled.description")}
              checked={config?.enabled ?? false}
              disabled={!config}
              onChange={(enabled) => config && save.mutate({ ...config, enabled })}
            />
          </SettingsRows>
        </SettingsCard>
      </Box>

      {config?.enabled ? (
        <Box>
          <SettingsSectionHeader
            title={t("settings.memory.summarizer.title")}
            description={t("settings.memory.summarizer.description")}
          />
          <SettingsCard>
            <SettingsRows>
              <SettingsControlRow
                title={t("settings.memory.summarizer.model.label")}
                description={t("settings.memory.summarizer.model.description")}
                control={
                  <ModelSelect
                    agent="ys"
                    value={config.model}
                    emptyLabel={t("settings.memory.summarizer.model.defaultOption")}
                    onChange={(model) => save.mutate({ ...config, model })}
                  />
                }
              />
              {modelsError ? (
                <Alert severity="warning" sx={{ mt: 1 }}>
                  {getErrorMessage(modelsError)}
                </Alert>
              ) : null}
            </SettingsRows>
          </SettingsCard>
        </Box>
      ) : null}

      {error ? (
        <Alert severity="error" sx={{ mt: 1 }}>
          {getErrorMessage(error)}
        </Alert>
      ) : null}

      <MemoryEntriesView />
    </Stack>
  );
}
