import { Alert, Box, Button, TableRow } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { useSelectedWorkspace } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { AddButton } from "@renderer/ui/common/AddButton";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsRowMenu } from "@renderer/ui/settings/SettingsRowMenu";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsActionsCell, SettingsItemCell, SettingsTable } from "@renderer/ui/settings/SettingsTable";
import type { McpServerInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useCustomizeActions } from "../../hooks/useCustomizeActions";
import { customizeKeys, customizeQueries } from "../../queries/customizeQueries";
import { McpServerDialog } from "./McpServerDialog";
import { McpSignInDialog } from "./McpSignInDialog";
import { McpToolsDialog } from "./McpToolsDialog";
import { describeMcpServerTarget } from "./mcpServerConfig";

/** A dialog the view shows for one server. */
type Opened =
  | { kind: "add" }
  | { kind: "edit" | "tools" | "signIn" | "remove" | "approve"; server: McpServerInfo }
  | null;

const MCP_KEY = "settings.customize.mcp";

/**
 * Lists the Yishan agent's MCP servers: the user's, which can be added, edited, turned off and
 * removed, those of the selected workspace's project, which wait for the user's approval, and
 * Yishan's built-in ones, which the Computer use settings page turns on and off.
 * Changes apply to sessions opened after them.
 */
export function McpSettingsView() {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const cwd = useSelectedWorkspace().workspace?.localPath;
  const query = useQuery(customizeQueries.mcpServers(scope, cwd));
  const servers = query.data?.servers ?? [];
  const { runAction, reportChange } = useCustomizeActions(customizeKeys.mcpServers(scope));
  const [opened, setOpened] = useState<Opened>(null);
  const close = () => setOpened(null);

  const run = (server: McpServerInfo, operation: string, call: () => Promise<unknown>) => {
    runAction({ id: server.name, operation, run: call, successKey: `${MCP_KEY}.messages.${operation}` });
  };
  const confirm = (kind: "remove" | "approve", server: McpServerInfo) => {
    close();
    if (kind === "remove") run(server, "removed", () => call("agentSession.mcpRemoveServer", server.name));
    else run(server, "approved", () => call("agentSession.mcpApproveServer", server.name, cwd));
  };

  return (
    <Box data-testid="mcp-settings-panel">
      <SettingsSectionHeader
        title={t(`${MCP_KEY}.title`)}
        description={t(`${MCP_KEY}.description`)}
        action={
          <AddButton
            label={t(`${MCP_KEY}.actions.add`)}
            onClick={() => setOpened({ kind: "add" })}
            data-testid="add-mcp-server-button"
          />
        }
      />
      <SettingsCard>
        {query.data?.errors.map((error) => (
          <Alert key={error} severity="warning" sx={{ mb: 1 }}>
            {error}
          </Alert>
        ))}
        <SettingsTable
          columns={[t(`${MCP_KEY}.columns.name`), ""]}
          isLoading={query.isPending}
          error={query.error ? getErrorMessage(query.error) : null}
          isEmpty={servers.length === 0}
          emptyLabel={t(`${MCP_KEY}.empty`)}
        >
          {servers.map((server) => (
            <TableRow key={server.name} data-testid={`mcp-server-row-${server.name}`}>
              <SettingsItemCell
                name={server.name}
                meta={serverMeta(server, t)}
                status={<ServerStatus server={server} />}
                details={[server.description, describeMcpServerTarget(server.config), server.error]}
              />
              <SettingsActionsCell>
                <ServerActions
                  server={server}
                  onOpen={(kind) => setOpened({ kind, server })}
                  onRun={(operation, call) => run(server, operation, call)}
                  cwd={cwd}
                />
              </SettingsActionsCell>
            </TableRow>
          ))}
        </SettingsTable>
      </SettingsCard>

      {opened?.kind === "add" ? (
        <McpServerDialog onClose={close} onSaved={() => reportChange(`${MCP_KEY}.messages.saved`)} />
      ) : null}
      {opened?.kind === "edit" ? (
        <McpServerDialog
          server={opened.server}
          onClose={close}
          onSaved={() => reportChange(`${MCP_KEY}.messages.saved`)}
        />
      ) : null}
      {opened?.kind === "tools" ? <McpToolsDialog server={opened.server} cwd={cwd} onClose={close} /> : null}
      {opened?.kind === "signIn" ? (
        <McpSignInDialog
          server={opened.server.name}
          cwd={cwd}
          onClose={close}
          onSignedIn={() => reportChange(`${MCP_KEY}.messages.signedIn`)}
        />
      ) : null}
      {opened?.kind === "remove" || opened?.kind === "approve" ? (
        <ConfirmDialog
          open
          title={t(`${MCP_KEY}.dialogs.${opened.kind}.title`)}
          description={t(`${MCP_KEY}.dialogs.${opened.kind}.description`, {
            name: opened.server.name,
            target: describeMcpServerTarget(opened.server.config),
          })}
          confirmLabel={t(`${MCP_KEY}.dialogs.${opened.kind}.confirm`)}
          confirmColor={opened.kind === "remove" ? "error" : "warning"}
          onCancel={close}
          onConfirm={() => confirm(opened.kind === "remove" ? "remove" : "approve", opened.server)}
        />
      ) : null}
    </Box>
  );
}

/** Calls a method that names a server, as a session in cwd sees it. */
function call(
  method: "agentSession.mcpRemoveServer" | "agentSession.mcpApproveServer" | "agentSession.mcpRevokeServer",
  server: string,
  cwd?: string,
): Promise<unknown> {
  return daemonClient.call(method, { server, cwd });
}

/** What the server is: where it is configured (unless the user's own), its transport, and its sign-in when it has one. */
function serverMeta(server: McpServerInfo, t: TFunction): string[] {
  return [
    server.scope === "project" || server.scope === "builtin" ? t(`${MCP_KEY}.scope.${server.scope}`) : "",
    server.transport ? t(`${MCP_KEY}.transport.${server.transport}`) : "",
    server.usesOAuth && server.signedIn ? t(`${MCP_KEY}.signedIn`) : "",
  ];
}

/** The server's one state worth a look, the most urgent first; none when it is ready to use. */
function ServerStatus({ server }: { server: McpServerInfo }) {
  const { t } = useTranslation();
  if (server.error) return <StatusBadge tone="error" label={t(`${MCP_KEY}.invalid`)} />;
  if (!server.enabled) return <StatusBadge tone="neutral" label={t(`${MCP_KEY}.disabled`)} />;
  if (!server.approved) return <StatusBadge tone="warning" label={t(`${MCP_KEY}.needsApproval`)} />;
  if (server.usesOAuth && !server.signedIn) return <StatusBadge tone="warning" label={t(`${MCP_KEY}.signedOut`)} />;
  return null;
}

type ServerActionsProps = {
  server: McpServerInfo;
  cwd: string | undefined;
  onOpen: (kind: "edit" | "tools" | "signIn" | "remove" | "approve") => void;
  onRun: (operation: string, call: () => Promise<unknown>) => void;
};

/** The row's buttons: what can be done to the server depends on where it is configured and its state. */
function ServerActions({ server, cwd, onOpen, onRun }: ServerActionsProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isUser = server.scope === "user";
  const isProject = server.scope === "project";
  const usable = !server.error && server.approved;
  const toggle = () =>
    onRun(server.enabled ? "disabled" : "enabled", () =>
      daemonClient.call("agentSession.mcpSetServerEnabled", { server: server.name, enabled: !server.enabled }),
    );
  const signOut = () =>
    onRun("signedOut", () => daemonClient.call("agentSession.mcpLogout", { server: server.name, cwd }));
  const revoke = () => onRun("revoked", () => call("agentSession.mcpRevokeServer", server.name, cwd));

  // State-driven calls to action stay on the row; everything else goes to the menu.
  return (
    <>
      {isProject && !server.error && !server.approved ? (
        <Button size="small" onClick={() => onOpen("approve")}>
          {t(`${MCP_KEY}.actions.approve`)}
        </Button>
      ) : null}
      {usable && server.usesOAuth && !server.signedIn ? (
        <Button size="small" onClick={() => onOpen("signIn")}>
          {t(`${MCP_KEY}.actions.signIn`)}
        </Button>
      ) : null}
      {usable ? (
        <Button size="small" onClick={() => onOpen("tools")}>
          {t(`${MCP_KEY}.actions.tools`)}
        </Button>
      ) : null}
      <SettingsRowMenu
        items={[
          ...(server.scope === "builtin"
            ? [
                {
                  key: "manage",
                  label: t(`${MCP_KEY}.actions.manageBuiltin`),
                  onClick: () => navigate("/settings?tab=computerUse"),
                },
              ]
            : []),
          ...(isUser ? [{ key: "edit", label: t(`${MCP_KEY}.actions.edit`), onClick: () => onOpen("edit") }] : []),
          ...(isUser && !server.error
            ? [
                {
                  key: "toggle",
                  label: t(`${MCP_KEY}.actions.${server.enabled ? "disable" : "enable"}`),
                  onClick: toggle,
                },
              ]
            : []),
          ...(usable && server.usesOAuth && server.signedIn
            ? [{ key: "signOut", label: t(`${MCP_KEY}.actions.signOut`), onClick: signOut }]
            : []),
          ...(isProject && !server.error && server.approved
            ? [{ key: "revoke", label: t(`${MCP_KEY}.actions.revoke`), onClick: revoke }]
            : []),
          ...(isUser
            ? [
                {
                  key: "remove",
                  label: t(`${MCP_KEY}.actions.remove`),
                  destructive: true,
                  onClick: () => onOpen("remove"),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
