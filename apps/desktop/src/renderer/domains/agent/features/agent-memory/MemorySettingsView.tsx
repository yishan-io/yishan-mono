import { Alert, Box, Stack } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import type { MemoryConfigResult } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ModelSelect } from "../select-model";

/** The memory summarizer always runs on Pi, so the model picker lists Pi models. */
const MEMORY_SUMMARIZER_AGENT_KIND = "pi" as const;

/** The editable subset used by the memory settings form. */
type MemoryConfig = Pick<MemoryConfigResult, "enabled" | "model">;

export function MemorySettingsView() {
  const { t } = useTranslation();
  const [config, setConfig] = useState<MemoryConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [models, setModels] = useState<Array<{ id: string; name: string }>>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const modelsRequestIdRef = useRef(0);

  const fetchModels = useCallback(async (forceRefresh = false) => {
    const requestId = modelsRequestIdRef.current + 1;
    modelsRequestIdRef.current = requestId;

    setModelsLoading(true);
    setModelsError(null);
    try {
      const result = await daemonClient.call(
        "agent.listModels",
        forceRefresh
          ? { agentKind: MEMORY_SUMMARIZER_AGENT_KIND, forceRefresh: true }
          : { agentKind: MEMORY_SUMMARIZER_AGENT_KIND },
      );
      if (modelsRequestIdRef.current !== requestId) {
        return;
      }
      setModels(result.models);
    } catch (error) {
      if (modelsRequestIdRef.current !== requestId) {
        return;
      }
      setModelsError(getErrorMessage(error));
      setModels([]);
    } finally {
      if (modelsRequestIdRef.current === requestId) {
        setModelsLoading(false);
      }
    }
  }, []);

  const fetchConfig = useCallback(async () => {
    try {
      const { enabled, model } = await daemonClient.call("memory.getConfig");
      setConfig({ enabled, model });
      setSaveError(null);
      fetchModels();
    } catch (error) {
      setSaveError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [fetchModels]);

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
                    models={models}
                    value={config?.model ?? ""}
                    disabled={loading || modelsLoading}
                    emptyLabel={t("settings.memory.summarizer.model.defaultOption")}
                    onChange={handleModelChange}
                  />
                }
              />
              {modelsError ? (
                <Alert severity="warning" sx={{ mt: 1 }}>
                  {modelsError}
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
