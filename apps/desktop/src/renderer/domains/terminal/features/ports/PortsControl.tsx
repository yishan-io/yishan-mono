import { useTabs } from "@renderer/app/contracts/tabs";
import { workspaceStore } from "@renderer/domains/workspace";
import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import type { DetectedPort } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { killProcess } from "../../mutations/terminalMutations";
import { terminalQueries } from "../../queries/terminalQueries";
import { findSessionByDaemonId, terminalSessionStore } from "../../state/terminalSessionStore";
import { PortsMenu } from "./PortsMenu";

/** Renders one workspace-scoped ports badge and dropdown with address, pid, and process columns. */
export function PortsControl() {
  const workspaceId = workspaceStore((state) => state.activeWorkspaceId);
  const tabs = useTabs();
  const [closingPids, setClosingPids] = useState<ReadonlySet<number>>(new Set());
  const hasTerminal = terminalSessionStore((state) =>
    Object.values(state.sessions).some((session) => session.workspaceId === workspaceId),
  );
  const { data: ports } = useQuery({ ...terminalQueries.ports(), enabled: hasTerminal });
  const workspacePorts = useMemo(
    () => ports?.filter((port) => port.workspaceId === workspaceId) ?? [],
    [ports, workspaceId],
  );

  if (!hasTerminal || workspacePorts.length === 0) {
    return null;
  }

  const selectPort = (port: DetectedPort) => {
    const target = findSessionByDaemonId(port.sessionId);
    if (!target) return;
    workspaceStore.getState().activateWorkspace({ workspaceId: target.workspaceId });
    tabs.select(target.id);
  };

  const closePort = async ({ pid }: DetectedPort) => {
    setClosingPids((current) => new Set(current).add(pid));
    try {
      await killProcess(pid);
    } catch (error) {
      showToast({
        severity: "error",
        title: i18n.t("terminal.notice.closePortFailed"),
        message: i18n.t("terminal.notice.killFailed", { pid, error: getErrorMessage(error) }),
      });
    } finally {
      setClosingPids((current) => new Set([...current].filter((closingPid) => closingPid !== pid)));
    }
  };

  return (
    <PortsMenu
      ports={workspacePorts}
      closingPids={closingPids}
      onSelect={selectPort}
      onClosePort={(port) => void closePort(port)}
    />
  );
}
