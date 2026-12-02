import { Box, Button, Chip, Snackbar, TableRow } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { call } from "@renderer/rpc";
import { OriginBadge } from "@renderer/ui/agent/OriginBadge";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsActionsCell, SettingsItemCell, SettingsTable } from "@renderer/ui/settings/SettingsTable";
import type { PiAgentInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCustomizeActions } from "../../hooks/useCustomizeActions";
import { customizeKeys, customizeQueries } from "../../queries/customizeQueries";
import { AgentDetailDialog } from "./AgentDefinitionDialogs";
import { CreateAgentDialog } from "./CreateAgentDialog";

type PendingAction = { kind: "remove" | "restore"; agent: PiAgentInfo };

/**
 * Lists agent definitions (official vs user) and supports create, edit /
 * overwrite, remove, and restore-to-official through the daemon.
 */
export function AgentsSettingsView() {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const query = useQuery(customizeQueries.agents(scope));
  const agents = query.data ?? [];
  const { runAction, notice, clearNotice, reportChange } = useCustomizeActions(customizeKeys.agents(scope));
  const [editing, setEditing] = useState<PiAgentInfo | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);

  const confirmPending = ({ kind, agent: { name } }: PendingAction) => {
    setPending(null);
    runAction({
      id: name,
      operation: kind,
      run: () =>
        kind === "remove" ? call("customize.agents.remove", { name }) : call("customize.agents.restore", { name }),
      successKey: `settings.customize.agents.messages.${kind}d`,
    });
  };

  return (
    <Box data-testid="agents-settings-panel">
      <SettingsCard>
        <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 1.5 }}>
          <Button onClick={() => setIsCreateOpen(true)} data-testid="create-agent-button">
            {t("settings.customize.agents.actions.create")}
          </Button>
        </Box>
        <SettingsTable
          columns={[t("settings.customize.agents.columns.name"), ""]}
          isLoading={query.isPending}
          error={query.error ? getErrorMessage(query.error) : null}
          isEmpty={agents.length === 0}
          emptyLabel={t("settings.customize.agents.empty")}
        >
          {agents.map((agent) => (
            <TableRow key={agent.name} data-testid={`agent-row-${agent.name}`}>
              <SettingsItemCell
                name={agent.name}
                badges={
                  <>
                    <OriginBadge
                      official={agent.official}
                      label={t(
                        agent.official
                          ? "settings.customize.agents.official"
                          : "settings.customize.agents.userInstalled",
                      )}
                    />
                    {agent.official ? (
                      <Chip
                        size="small"
                        label={t("settings.customize.agents.managed")}
                        variant="outlined"
                        sx={{ fontSize: "0.7rem", height: 22 }}
                      />
                    ) : null}
                  </>
                }
                details={[agent.description]}
              />
              <SettingsActionsCell>
                <Button size="small" onClick={() => setEditing(agent)}>
                  {t("settings.customize.agents.actions.edit")}
                </Button>
                {agent.official ? (
                  <Button size="small" onClick={() => setPending({ kind: "restore", agent })}>
                    {t("settings.customize.agents.actions.restore")}
                  </Button>
                ) : (
                  <Button size="small" color="error" onClick={() => setPending({ kind: "remove", agent })}>
                    {t("settings.customize.agents.actions.remove")}
                  </Button>
                )}
              </SettingsActionsCell>
            </TableRow>
          ))}
        </SettingsTable>
      </SettingsCard>

      {editing ? <AgentDetailDialog agent={editing} onClose={() => setEditing(null)} onChanged={reportChange} /> : null}

      {isCreateOpen ? (
        <CreateAgentDialog
          onClose={() => setIsCreateOpen(false)}
          onCreated={() => reportChange("settings.customize.agents.messages.created")}
        />
      ) : null}

      {pending ? (
        <ConfirmDialog
          open
          title={t(`settings.customize.agents.dialogs.${pending.kind}.title`)}
          description={t(`settings.customize.agents.dialogs.${pending.kind}.description`, { name: pending.agent.name })}
          confirmLabel={t(`settings.customize.agents.dialogs.${pending.kind}.confirm`)}
          confirmColor={pending.kind === "remove" ? "error" : "warning"}
          onCancel={() => setPending(null)}
          onConfirm={() => confirmPending(pending)}
        />
      ) : null}

      <Snackbar open={notice !== null} autoHideDuration={4000} onClose={clearNotice} message={notice ?? ""} />
    </Box>
  );
}
