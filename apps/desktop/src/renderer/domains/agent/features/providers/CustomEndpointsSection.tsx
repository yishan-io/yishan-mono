import { Box, Button, TableRow } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { AddButton } from "@renderer/ui/common/AddButton";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { RowActionsMenu } from "@renderer/ui/common/RowActionsMenu";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsActionsCell, SettingsItemCell, SettingsTable } from "@renderer/ui/settings/SettingsTable";
import type { AgentEndpoint } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { removeEndpoint } from "../../mutations/endpointMutations";
import { endpointQueries } from "../../queries/endpointQueries";
import { EndpointDialog } from "./EndpointDialog";

const KEY = "settings.providers.endpoints";

type Opened = { kind: "add" } | { kind: "edit" | "remove"; endpoint: AgentEndpoint };

/** Lists the custom model endpoints (LiteLLM, company gateways) of the Yishan agent, with add, edit and remove. */
export function CustomEndpointsSection() {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<Opened | null>(null);
  const query = useQuery(endpointQueries.list(useQueryScope()));
  const endpoints = query.data ?? [];
  const remove = useMutation({
    networkMode: "always",
    mutationFn: (id: string) => removeEndpoint(id),
    onSuccess: () => setOpened(null),
  });
  const close = () => {
    remove.reset();
    setOpened(null);
  };

  return (
    <Box sx={{ mt: 4 }} data-testid="custom-endpoints-section">
      <SettingsSectionHeader
        title={t(`${KEY}.title`)}
        description={t(`${KEY}.description`)}
        action={<AddButton label={t(`${KEY}.actions.add`)} onClick={() => setOpened({ kind: "add" })} />}
      />
      <SettingsCard>
        <SettingsTable
          columns={[t(`${KEY}.columns.name`), ""]}
          isLoading={query.isPending}
          error={query.error ? getErrorMessage(query.error) : null}
          isEmpty={endpoints.length === 0}
          emptyLabel={t(`${KEY}.empty`)}
        >
          {endpoints.map((endpoint) => (
            <TableRow key={endpoint.id} data-testid={`endpoint-row-${endpoint.id}`}>
              <SettingsItemCell
                name={endpoint.name}
                meta={[endpoint.id, t(`${KEY}.api.${endpoint.api}`, { defaultValue: endpoint.api })]}
                status={endpoint.hasKey ? null : <StatusBadge tone="warning" label={t(`${KEY}.noKey`)} />}
                details={[
                  endpoint.baseUrl,
                  t(`${KEY}.modelCount`, {
                    count: endpoint.models.length,
                    models: endpoint.models.map((model) => model.id).join(", "),
                  }),
                ]}
              />
              <SettingsActionsCell>
                <Button size="small" onClick={() => setOpened({ kind: "edit", endpoint })}>
                  {t(`${KEY}.actions.edit`)}
                </Button>
                <RowActionsMenu
                  items={[
                    {
                      key: "remove",
                      label: t(`${KEY}.actions.remove`),
                      destructive: true,
                      onClick: () => setOpened({ kind: "remove", endpoint }),
                    },
                  ]}
                />
              </SettingsActionsCell>
            </TableRow>
          ))}
        </SettingsTable>
      </SettingsCard>
      {opened?.kind === "add" ? <EndpointDialog onClose={close} /> : null}
      {opened?.kind === "edit" ? <EndpointDialog endpoint={opened.endpoint} onClose={close} /> : null}
      {opened?.kind === "remove" ? (
        <ConfirmDialog
          open
          title={t(`${KEY}.removeDialog.title`)}
          description={t(`${KEY}.removeDialog.description`, { name: opened.endpoint.name })}
          error={remove.error ? getErrorMessage(remove.error) : null}
          confirmLabel={t(`${KEY}.actions.remove`)}
          confirmColor="error"
          busy={remove.isPending}
          onCancel={close}
          onConfirm={() => remove.mutate(opened.endpoint.id)}
        />
      ) : null}
    </Box>
  );
}
