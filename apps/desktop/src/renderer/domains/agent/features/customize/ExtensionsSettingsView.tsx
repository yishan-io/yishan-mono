import { Box, Button } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsTable } from "@renderer/ui/settings/SettingsTable";
import type { PiExtensionInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCustomizeActions } from "../../hooks/useCustomizeActions";
import { customizeKeys, customizeQueries } from "../../queries/customizeQueries";
import { AddFromSourceDialog } from "./AddFromSourceDialog";
import { ExtensionRow } from "./ExtensionRow";

/**
 * Lists installed pi extensions with official-vs-user classification and
 * supports install/update/remove through the daemon (pi CLI under the hood).
 */
export function ExtensionsSettingsView() {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const query = useQuery(customizeQueries.extensions(scope));
  const extensions = query.data ?? [];
  const { runAction, running, reportChange } = useCustomizeActions(customizeKeys.extensions(scope));
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [removing, setRemoving] = useState<PiExtensionInfo | null>(null);

  return (
    <Box data-testid="extensions-settings-panel">
      <SettingsCard>
        <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 1.5 }}>
          <Button onClick={() => setIsAddOpen(true)} data-testid="add-extension-button">
            {t("settings.customize.extensions.actions.add")}
          </Button>
        </Box>
        <SettingsTable
          columns={[
            t("settings.customize.extensions.columns.name"),
            t("settings.customize.extensions.columns.version"),
            "",
          ]}
          isLoading={query.isPending}
          error={query.error ? getErrorMessage(query.error) : null}
          isEmpty={extensions.length === 0}
          emptyLabel={t("settings.customize.extensions.empty")}
        >
          {extensions.map((extension) => (
            <ExtensionRow
              key={extension.source}
              extension={extension}
              isBusy={running?.id === extension.source}
              isUpdating={running?.id === extension.source && running.operation === "update"}
              onUpdate={() =>
                runAction({
                  id: extension.source,
                  operation: "update",
                  run: () => daemonClient.call("customize.extensions.update", { source: extension.source }),
                  successKey: "settings.customize.extensions.messages.updated",
                })
              }
              onRemove={() => setRemoving(extension)}
            />
          ))}
        </SettingsTable>
      </SettingsCard>

      {isAddOpen ? (
        <AddFromSourceDialog
          texts="settings.customize.extensions"
          install={(source) => daemonClient.call("customize.extensions.install", { source })}
          onClose={() => setIsAddOpen(false)}
          onInstalled={() => reportChange("settings.customize.extensions.messages.installed")}
        />
      ) : null}

      {removing ? (
        <ConfirmDialog
          open
          title={t("settings.customize.extensions.dialogs.remove.title")}
          description={t("settings.customize.extensions.dialogs.remove.description", { name: removing.name })}
          confirmLabel={t("settings.customize.extensions.dialogs.remove.confirm")}
          confirmColor="error"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            setRemoving(null);
            runAction({
              id: removing.source,
              operation: "remove",
              run: () => daemonClient.call("customize.extensions.remove", { source: removing.source }),
              successKey: "settings.customize.extensions.messages.removed",
            });
          }}
        />
      ) : null}
    </Box>
  );
}
