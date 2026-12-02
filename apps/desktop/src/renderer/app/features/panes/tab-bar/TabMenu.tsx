import { Divider, Menu, MenuItem } from "@mui/material";
import { fetchAgentSessionFilePath } from "@renderer/domains/agent";
import { copyToClipboard } from "@renderer/platform/clipboard";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  closeAllTabsWithCleanup,
  closeOtherTabsWithCleanup,
  promoteTabWithCleanup,
} from "../../../commands/tabCloseHandler";
import { tabStore } from "../../../state/tabStore";
import type { Tab } from "../../../state/tabs";
import { closePaneTab, toggleTabPinned } from "../paneActions";

type Props = {
  tab: Tab;
  position: { top: number; left: number };
  onClose: () => void;
};

/** The file of an agent transcript: "" while it is not known or does not exist yet. */
function useSessionFilePath(sessionId: string | undefined): string {
  const [filePath, setFilePath] = useState("");

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    fetchAgentSessionFilePath(sessionId)
      .then((path) => {
        if (!cancelled) setFilePath(path);
      })
      .catch((error: unknown) => console.error("Failed to resolve session file path", getErrorMessage(error)));
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return filePath;
}

/** The context menu of one tab. */
export function TabMenu({ tab, position, onClose }: Props) {
  const { t } = useTranslation();
  const sessionId = tab.kind === "agent-chat" || tab.kind === "agent-subagent" ? tab.id : undefined;
  const sessionFilePath = useSessionFilePath(sessionId);
  const isOnlyTab = tabStore((state) => state.tabs.filter((item) => item.workspaceId === tab.workspaceId).length <= 1);

  const item = (label: string, action: () => void, disabled = false) => (
    <MenuItem
      disabled={disabled}
      onClick={() => {
        action();
        onClose();
      }}
    >
      {label}
    </MenuItem>
  );

  return (
    <Menu open onClose={onClose} disableRestoreFocus anchorReference="anchorPosition" anchorPosition={position}>
      {tab.preview ? item(t("tabs.actions.keepOpen"), () => promoteTabWithCleanup(tab.id)) : null}
      {item(t(tab.pinned ? "tabs.actions.unpin" : "tabs.actions.pin"), () => toggleTabPinned(tab.id))}
      {item(t("tabs.actions.close"), () => closePaneTab(tab.workspaceId, tab.id), tab.pinned)}
      {item(t("tabs.actions.closeOthers"), () => closeOtherTabsWithCleanup(tab.id), isOnlyTab)}
      {item(t("tabs.actions.closeAll"), () => closeAllTabsWithCleanup(tab.id))}
      {sessionId ? <Divider sx={{ my: 0.5 }} /> : null}
      {sessionId ? item(t("tabs.actions.copySessionId"), () => void copyToClipboard(sessionId)) : null}
      {sessionId
        ? item(
            t("tabs.actions.copySessionFilePath"),
            () => void copyToClipboard(sessionFilePath),
            sessionFilePath === "",
          )
        : null}
    </Menu>
  );
}
