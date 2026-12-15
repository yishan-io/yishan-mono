import { Alert, Box } from "@mui/material";
import { ModelSelect } from "@renderer/domains/model";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ConversationPointConfig } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { pointQueries } from "../../queries/pointQueries";

/** Whether chats keep a list of their points, and the model that reads them. */
export function PointSettingsView() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const configQuery = pointQueries.config(useQueryScope());
  const { data, error: loadError } = useQuery(configQuery);
  const save = useMutation({
    networkMode: "always",
    scope: { id: "points-config" },
    mutationFn: (config: ConversationPointConfig) => daemonClient.call("points.updateConfig", config),
    onSettled: () => queryClient.invalidateQueries({ queryKey: configQuery.queryKey }),
  });

  // A change shows at once, and goes back to what the daemon has when it could not be saved.
  const config = save.isPending ? save.variables : data;
  const error = save.error ?? loadError;

  return (
    <Box data-testid="point-settings">
      <SettingsSectionHeader title={t("settings.points.title")} description={t("settings.points.description")} />
      {config ? (
        <SettingsCard>
          <SettingsRows>
            <SettingsToggleRow
              title={t("settings.points.enabled.label")}
              description={t("settings.points.enabled.description")}
              checked={config.enabled}
              onChange={(enabled) => save.mutate({ ...config, enabled })}
            />
            <SettingsControlRow
              title={t("settings.points.model.label")}
              description={t("settings.points.model.description")}
              control={
                <ModelSelect
                  value={config.model}
                  emptyLabel={t("settings.memory.summarizer.model.defaultOption")}
                  onChange={(model) => save.mutate({ ...config, model })}
                />
              }
            />
          </SettingsRows>
        </SettingsCard>
      ) : null}
      {error ? (
        <Alert severity="error" sx={{ mt: 1 }}>
          {getErrorMessage(error)}
        </Alert>
      ) : null}
    </Box>
  );
}
