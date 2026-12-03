import { Alert, Box, Stack } from "@mui/material";
import { ModelSelect, useModels } from "@renderer/domains/model";
import { daemonClient } from "@renderer/transport/daemon";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import type { MemoryConfigResult } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/** The editable subset used by the memory settings form. */
type MemoryConfig = Pick<MemoryConfigResult, "enabled" | "model">;

export function MemorySettingsView() {
  const { t } = useTranslation();
  const [config, setConfig] = useState<MemoryConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { error: modelsError } = useModels();

  const fetchConfig = useCallback(async () => {
    try {
      const { enabled, model } = await daemonClient.call("memory.getConfig");
      setConfig({ enabled, model });
      setSaveError(null);
    } catch (error) {
      setSaveError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const persistConfig = useCallback(async (next: MemoryConfig) => {
    setConfig(next);
    try {
      await daemonClient.call("memory.updateConfig", next);
      setSaveError(null);
    } catch (error) {
      setSaveError(getErrorMessage(error));
    }
  }, []);

  const handleEnabledChange = useCallback(
    (checked: boolean) => {
      if (!config) return;
      persistConfig({ ...config, enabled: checked });
    },
    [config, persistConfig],
  );

  const handleModelChange = useCallback(
    (modelId: string) => {
      if (!config) {
        return;
      }
      void persistConfig({ ...config, model: modelId });
    },
    [config, persistConfig],
  );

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
              disabled={loading}
              onChange={handleEnabledChange}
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
                    value={config?.model ?? ""}
                    disabled={loading}
                    emptyLabel={t("settings.memory.summarizer.model.defaultOption")}
                    onChange={handleModelChange}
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

      {saveError ? (
        <Alert severity="error" sx={{ mt: 1 }}>
          {saveError}
        </Alert>
      ) : null}
    </Stack>
  );
}
