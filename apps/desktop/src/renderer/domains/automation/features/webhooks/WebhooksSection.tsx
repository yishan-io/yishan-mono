import { Box, Button, TableRow } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { AddButton } from "@renderer/ui/common/AddButton";
import { RowActionsMenu } from "@renderer/ui/common/RowActionsMenu";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsActionsCell, SettingsItemCell, SettingsTable } from "@renderer/ui/settings/SettingsTable";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { Webhook } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useWebhooksQuery } from "../../hooks/useWebhooks";
import { CreateWebhookDialog } from "./CreateWebhookDialog";
import { RevokeWebhookDialog } from "./RevokeWebhookDialog";
import { WebhookDetailsDialog } from "./WebhookDetailsDialog";

const KEY = "settings.eventSources";

type Opened = { kind: "create" } | { kind: "details" | "revoke"; webhook: Webhook };

type Props = {
  /** False while a webhook cannot be created: it needs the account and the relay. */
  canCreate: boolean;
};

/** The webhooks of this computer: URLs that other services send signed requests to, to start automations. */
export function WebhooksSection({ canCreate }: Props) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<Opened | null>(null);
  const query = useWebhooksQuery();
  const webhooks = query.data ?? [];
  const close = () => setOpened(null);
  useDialogRegistration(opened !== null);

  return (
    <Box>
      <SettingsSectionHeader
        title={t(`${KEY}.webhooks.title`)}
        description={t(`${KEY}.webhooks.description`)}
        action={
          <AddButton
            label={t(`${KEY}.webhooks.add`)}
            disabled={!canCreate}
            onClick={() => setOpened({ kind: "create" })}
          />
        }
      />
      <SettingsCard>
        <SettingsTable
          columns={[t(`${KEY}.webhooks.name`), ""]}
          isLoading={query.isPending}
          error={query.error ? getErrorMessage(query.error) : null}
          isEmpty={webhooks.length === 0}
          emptyLabel={t(`${KEY}.webhooks.empty`)}
        >
          {webhooks.map((webhook) => (
            <TableRow key={webhook.id}>
              <SettingsItemCell
                name={webhook.label}
                meta={[t(`${KEY}.webhooks.created`, { date: new Date(webhook.createdAt).toLocaleDateString() })]}
              />
              <SettingsActionsCell>
                <Button
                  size="small"
                  sx={{ whiteSpace: "nowrap" }}
                  onClick={() => setOpened({ kind: "details", webhook })}
                >
                  {t(`${KEY}.webhooks.howToSend`)}
                </Button>
                <RowActionsMenu
                  items={[
                    {
                      key: "revoke",
                      label: t(`${KEY}.revoke.confirm`),
                      destructive: true,
                      onClick: () => setOpened({ kind: "revoke", webhook }),
                    },
                  ]}
                />
              </SettingsActionsCell>
            </TableRow>
          ))}
        </SettingsTable>
      </SettingsCard>
      {opened?.kind === "create" ? <CreateWebhookDialog onClose={close} /> : null}
      {opened?.kind === "details" ? <WebhookDetailsDialog webhook={opened.webhook} onClose={close} /> : null}
      {opened?.kind === "revoke" ? <RevokeWebhookDialog webhook={opened.webhook} onClose={close} /> : null}
    </Box>
  );
}
