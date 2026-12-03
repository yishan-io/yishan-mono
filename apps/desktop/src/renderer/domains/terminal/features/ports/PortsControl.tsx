import { useTabs } from "@renderer/app/contracts/tabs";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { daemonClient } from "@renderer/transport/daemon";
import { subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import type { DetectedPort } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect, useMemo, useState } from "react";
import { useTerminalSessionsByDaemonId } from "../../hooks/useTerminalSessionsByDaemonId";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { PortsMenu } from "./PortsMenu";

/** Renders one workspace-scoped ports badge and dropdown with address, pid, and process columns. */
export function PortsControl() {
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const tabs = useTabs();
  const [detectedPorts, setDetectedPorts] = useState<DetectedPort[]>([]);
  const [closingPids, setClosingPids] = useState<ReadonlySet<number>>(new Set());
  const workspacePorts = useMemo(
    () => detectedPorts.filter((entry) => entry.workspaceId === selectedWorkspaceId),
    [detectedPorts, selectedWorkspaceId],
  );
  const hasTerminalTabInSelectedWorkspace = terminalSessionStore((state) =>
    Object.values(state.sessions).some((session) => session.workspaceId === selectedWorkspaceId),
  );
  const terminalSessionByDaemonId = useTerminalSessionsByDaemonId();

  useEffect(() => {
    if (!selectedWorkspaceId || !hasTerminalTabInSelectedWorkspace) {
      setDetectedPorts([]);
      return;
    }

    let cancelled = false;

    /** Refreshes one latest terminal port snapshot for workspace badge rendering. */
    const refreshDetectedPorts = async () => {
      try {
        const nextPorts = await daemonClient.call("terminal.listDetectedPorts");
        if (!cancelled) {
          setDetectedPorts(nextPorts);
        }
      } catch (error) {
        if (!cancelled) {
          setDetectedPorts([]);
        }
        console.error("[PortsControl] Failed to load detected ports", error);
      }
    };

    const unsubscribePortsChanged = subscribeDaemonEvent("terminal.detectedPorts.changed", ({ ports }) => {
      if (!cancelled) {
        setDetectedPorts(ports);
      }
    });

    void refreshDetectedPorts();

    return () => {
      cancelled = true;
      unsubscribePortsChanged();
    };
  }, [hasTerminalTabInSelectedWorkspace, selectedWorkspaceId]);

  if (workspacePorts.length === 0) {
    return null;
  }

  const selectPort = (port: DetectedPort) => {
    const target = terminalSessionByDaemonId.get(port.sessionId);
    if (!target) return;
    workspaceSelectionStore.getState().activateWorkspace({ workspaceId: target.workspaceId });
    tabs.select(target.id);
  };

  const closePort = async ({ pid }: DetectedPort) => {
    setClosingPids((current) => new Set(current).add(pid));
    try {
      await daemonClient.call("terminal.killProcess", { pid });
      setDetectedPorts(await daemonClient.call("terminal.listDetectedPorts"));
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
