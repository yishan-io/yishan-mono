import { Alert, Box, Button, Chip, TableRow } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { OriginBadge } from "@renderer/ui/agent/OriginBadge";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { SettingsAddButton } from "@renderer/ui/settings/SettingsAddButton";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsRowMenu } from "@renderer/ui/settings/SettingsRowMenu";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsActionsCell, SettingsItemCell, SettingsTable } from "@renderer/ui/settings/SettingsTable";
import type { AgentRoleInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCustomizeActions } from "../../hooks/useCustomizeActions";
import { customizeKeys, customizeQueries } from "../../queries/customizeQueries";
import { CreateAgentDialog } from "./CreateAgentDialog";
import { EditAgentDialog } from "./EditAgentDialog";
import { applyFrontmatterMetadata } from "./agentDefinitionFrontmatter";

type PendingAction = { kind: "remove" | "restore"; agent: AgentRoleInfo };

const CHIP_SX = { fontSize: "0.7rem", height: 22 };

/**
 * Lists the Yishan agent's subagent roles (built-in, replaced by the user, or the user's own) and
 * the role files that could not be read. A role can be created, edited, turned off, restored to its
 * built-in version, or removed.
 */
export function AgentsSettingsView() {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const query = useQuery(customizeQueries.roles(scope));
  const roles = query.data?.roles ?? [];
  const problems = query.data?.problems ?? [];
  const { runAction, reportChange } = useCustomizeActions(customizeKeys.roles(scope));
  const [editing, setEditing] = useState<AgentRoleInfo | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);

  const confirmPending = ({ kind, agent: { name } }: PendingAction) => {
    setPending(null);
    runAction({
      id: name,
      operation: kind,
      run: () => daemonClient.call("agentSession.removeRole", { name }),
      successKey: `settings.customize.agents.messages.${kind}d`,
    });
  };

  const toggleDisabled = ({ name, disabled }: AgentRoleInfo) => {
    runAction({
      id: name,
      operation: "toggle",
      run: () => setDisabled(name, !disabled),
      successKey: `settings.customize.agents.messages.${disabled ? "enabled" : "disabled"}`,
    });
  };

  return (
    <Box data-testid="agents-settings-panel">
      <SettingsSectionHeader
        title={t("settings.customize.agents.title")}
        description={t("settings.customize.agents.description")}
        action={
          <SettingsAddButton
            label={t("settings.customize.agents.actions.create")}
            onClick={() => setIsCreateOpen(true)}
            data-testid="create-agent-button"
          />
        }
      />
      <SettingsCard>
        {problems.map((problem) => (
          <Alert key={problem.path} severity="warning" sx={{ mb: 1 }}>
            {t("settings.customize.agents.problem", { path: problem.path, reason: describeProblem(problem) })}
          </Alert>
        ))}
        <SettingsTable
          columns={[t("settings.customize.agents.columns.name"), ""]}
          isLoading={query.isPending}
          error={query.error ? getErrorMessage(query.error) : null}
          isEmpty={roles.length === 0}
          emptyLabel={t("settings.customize.agents.empty")}
        >
          {roles.map((agent) => (
            <TableRow key={agent.name} data-testid={`agent-row-${agent.name}`}>
              <SettingsItemCell
                name={agent.name}
                badges={
                  <>
                    <OriginBadge official={agent.source === "builtin"} />
                    <Chip
                      size="small"
                      variant="outlined"
                      label={t(`settings.customize.agents.access.${agent.access}`)}
                      sx={CHIP_SX}
                    />
                    {agent.overrides ? (
                      <Chip size="small" label={t("settings.customize.agents.overridden")} sx={CHIP_SX} />
                    ) : null}
                    {agent.disabled ? (
                      <Chip size="small" color="warning" label={t("settings.customize.agents.disabled")} sx={CHIP_SX} />
                    ) : null}
                  </>
                }
                details={[agent.description, ...(agent.warnings ?? [])]}
              />
              <SettingsActionsCell>
                <Button size="small" onClick={() => setEditing(agent)}>
                  {t("settings.customize.agents.actions.edit")}
                </Button>
                <SettingsRowMenu
                  items={[
                    {
                      key: "toggle",
                      label: t(`settings.customize.agents.actions.${agent.disabled ? "enable" : "disable"}`),
                      onClick: () => toggleDisabled(agent),
                    },
                    ...(agent.overrides
                      ? [
                          {
                            key: "restore",
                            label: t("settings.customize.agents.actions.restore"),
                            onClick: () => setPending({ kind: "restore", agent }),
                          },
                        ]
                      : []),
                    ...(agent.source === "user" && !agent.overrides
                      ? [
                          {
                            key: "remove",
                            label: t("settings.customize.agents.actions.remove"),
                            destructive: true,
                            onClick: () => setPending({ kind: "remove", agent }),
                          },
                        ]
                      : []),
                  ]}
                />
              </SettingsActionsCell>
            </TableRow>
          ))}
        </SettingsTable>
      </SettingsCard>

      {editing ? <EditAgentDialog agent={editing} onClose={() => setEditing(null)} onChanged={reportChange} /> : null}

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
    </Box>
  );
}

/** Turns a role on or off in the user's file of it; a built-in role gets one. */
async function setDisabled(name: string, disabled: boolean): Promise<void> {
  const { content } = await daemonClient.call("agentSession.roleDetail", { name });
  await daemonClient.call("agentSession.saveRole", {
    name,
    content: applyFrontmatterMetadata(content, { disabled: disabled ? "true" : "" }),
    expectedOriginalContent: content,
  });
}

function describeProblem({ field, reason }: { field?: string; reason: string }): string {
  return field ? `${field} ${reason}` : reason;
}
