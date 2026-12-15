import { Alert, Box, Button, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ComputerUsePermissions, ComputerUseStatus } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { COMPUTER_USE_INSTALL_TIMEOUT_MS, computerUseKeys, computerUseQueries } from "../../queries/computerUseQueries";
import { customizeKeys } from "../../queries/customizeQueries";

const KEY = "settings.customize.computerUse";

type Change = { kind: "enable" } | { kind: "disable" } | { kind: "uninstall" } | { kind: "permissions" };

function runChange(change: Change): Promise<unknown> {
  switch (change.kind) {
    case "enable":
      return daemonClient.call("computerUse.setEnabled", { enabled: true }, COMPUTER_USE_INSTALL_TIMEOUT_MS);
    case "disable":
      return daemonClient.call("computerUse.setEnabled", { enabled: false });
    case "uninstall":
      return daemonClient.call("computerUse.uninstall");
    case "permissions":
      return daemonClient.call("computerUse.openPermissions");
  }
}

/**
 * The computer use setting: turning it on installs open-computer-use and gives new Yishan agent sessions its
 * tools. Shows the install and, on macOS, the grants open-computer-use needs.
 */
export function ComputerUseCard() {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  const query = useQuery(computerUseQueries.status(scope));
  const [confirmingUninstall, setConfirmingUninstall] = useState(false);
  const change = useMutation({
    mutationFn: runChange,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: computerUseKeys.status(scope) });
      void queryClient.invalidateQueries({ queryKey: customizeKeys.mcpServers(scope) });
    },
  });
  const status = query.data;
  const busy = change.isPending;
  const installing = busy && change.variables?.kind === "enable";

  return (
    <SettingsCard>
      {query.isPending ? <CenteredSpinner /> : null}
      {query.error ? <Alert severity="error">{getErrorMessage(query.error)}</Alert> : null}
      {change.error ? (
        <Alert severity="error" sx={{ mb: 1 }} data-testid="computer-use-error">
          {getErrorMessage(change.error)}
        </Alert>
      ) : null}
      {status ? (
        <SettingsRows>
          <SettingsToggleRow
            title={t(`${KEY}.title`)}
            description={t(`${KEY}.description`)}
            checked={status.enabled || installing}
            disabled={busy || !status.supported}
            onChange={(enabled) => change.mutate({ kind: enabled ? "enable" : "disable" })}
          />
          <InstallRow
            status={status}
            installing={installing}
            busy={busy}
            onUninstall={() => setConfirmingUninstall(true)}
          />
          {status.installed && (status.permissions || status.permissionsError) ? (
            <PermissionsRow
              permissions={status.permissions}
              error={status.permissionsError}
              busy={busy}
              onOpen={() => change.mutate({ kind: "permissions" })}
            />
          ) : null}
        </SettingsRows>
      ) : null}
      <ConfirmDialog
        open={confirmingUninstall}
        title={t(`${KEY}.uninstallDialog.title`)}
        description={t(`${KEY}.uninstallDialog.description`)}
        confirmLabel={t(`${KEY}.uninstallDialog.confirm`)}
        confirmColor="error"
        onCancel={() => setConfirmingUninstall(false)}
        onConfirm={() => {
          setConfirmingUninstall(false);
          change.mutate({ kind: "uninstall" });
        }}
      />
    </SettingsCard>
  );
}

type InstallRowProps = {
  status: ComputerUseStatus;
  installing: boolean;
  busy: boolean;
  onUninstall: () => void;
};

/** Whether open-computer-use is installed, and the button that removes it. */
function InstallRow({ status, installing, busy, onUninstall }: InstallRowProps) {
  const { t } = useTranslation();
  const label = !status.supported
    ? t(`${KEY}.install.unsupported`)
    : installing
      ? t(`${KEY}.install.installing`, { version: status.version })
      : status.installed
        ? t(`${KEY}.install.installed`, { version: status.version })
        : t(`${KEY}.install.notInstalled`);
  return (
    <SettingsControlRow
      title={
        <Typography variant="body2" data-testid="computer-use-install-state">
          {label}
        </Typography>
      }
      control={
        status.installed ? (
          <Button size="small" disabled={busy} onClick={onUninstall}>
            {t(`${KEY}.actions.uninstall`)}
          </Button>
        ) : (
          <Box component="span" />
        )
      }
    />
  );
}

type PermissionsRowProps = {
  permissions: ComputerUsePermissions | undefined;
  error: string | undefined;
  busy: boolean;
  onOpen: () => void;
};

/**
 * open-computer-use's own macOS grants, and the button that opens its permission onboarding while one is missing.
 * With both granted the onboarding has nothing to ask and quits at once, so the button would do nothing.
 */
function PermissionsRow({ permissions, error, busy, onOpen }: PermissionsRowProps) {
  const { t } = useTranslation();
  const allGranted = permissions?.accessibility === "granted" && permissions.screenRecording === "granted";
  return (
    <SettingsControlRow
      title={
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          {permissions ? (
            <>
              <PermissionChip label={t(`${KEY}.permissions.accessibility`)} value={permissions.accessibility} />
              <PermissionChip label={t(`${KEY}.permissions.screenRecording`)} value={permissions.screenRecording} />
            </>
          ) : (
            <Typography variant="body2" color="warning">
              {t(`${KEY}.permissions.unknown`, { error })}
            </Typography>
          )}
        </Box>
      }
      control={
        allGranted ? (
          <Box component="span" />
        ) : (
          <Button size="small" disabled={busy} onClick={onOpen}>
            {t(`${KEY}.actions.openPermissions`)}
          </Button>
        )
      }
    />
  );
}

function PermissionChip({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const granted = value === "granted";
  return (
    <StatusBadge
      tone={granted ? "success" : "warning"}
      label={`${label}: ${t(`${KEY}.permissions.${granted ? "granted" : "missing"}`)}`}
      data-testid={`computer-use-permission-${granted ? "granted" : "missing"}`}
    />
  );
}
