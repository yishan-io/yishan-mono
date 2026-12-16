import { ButtonBase } from "@mui/material";
import { usePreference } from "@renderer/domains/preferences";
import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import type { DetectedPort } from "@yishan-io/core/daemon/generated";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { killProcess } from "../../mutations/terminalMutations";
import { portsControlPreference } from "../../queries/portsControlPreference";
import { terminalQueries } from "../../queries/terminalQueries";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { PortsMenu } from "./PortsMenu";

const NO_PORTS: DetectedPort[] = [];

/**
 * The ports a terminal tab listens on, after its title: the first port and how many more (":5173 +2").
 * A click lists them all, each with a close action. Hidden while the ports switch in Settings is off.
 */
export function TerminalTabPorts({ tabId }: { tabId: string }) {
  const { t } = useTranslation();
  // Waits for its switch to load, so a hidden one never fetches.
  const isEnabled = usePreference(portsControlPreference)?.isEnabled ?? false;
  const daemonSessionId = terminalSessionStore((state) => state.sessions[tabId]?.daemonSessionId);
  const { data: allPorts = NO_PORTS } = useQuery({ ...terminalQueries.ports(), enabled: isEnabled });
  const ports = useMemo(
    () => (daemonSessionId ? allPorts.filter((port) => port.sessionId === daemonSessionId) : NO_PORTS),
    [allPorts, daemonSessionId],
  );
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [closingPids, setClosingPids] = useState<ReadonlySet<number>>(new Set());

  const [first] = ports;
  if (!isEnabled || !first) return null;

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
    <>
      <ButtonBase
        aria-label={t("terminal.ports.toggleLabel", { count: ports.length })}
        onClick={(event) => {
          event.stopPropagation();
          setAnchorEl(event.currentTarget);
        }}
        sx={{
          flexShrink: 0,
          px: 0.5,
          borderRadius: 0.5,
          fontFamily: MONO_FONT_FAMILY,
          fontSize: 11,
          color: "text.secondary",
          "&:hover": { color: "text.primary" },
        }}
      >
        :{first.port}
        {ports.length > 1 ? ` +${ports.length - 1}` : null}
      </ButtonBase>
      <PortsMenu
        anchorEl={anchorEl}
        ports={ports}
        closingPids={closingPids}
        onClose={() => setAnchorEl(null)}
        onClosePort={(port) => void closePort(port)}
      />
    </>
  );
}
