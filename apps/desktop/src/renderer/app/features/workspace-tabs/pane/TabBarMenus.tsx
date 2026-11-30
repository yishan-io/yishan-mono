import { Divider, Menu, MenuItem } from "@mui/material";
import { copyToClipboard } from "@renderer/platform/clipboard";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

type TabContextMenuState = {
  mouseX: number;
  mouseY: number;
  tabId: string;
} | null;

type Tab = {
  id: string;
  title: string;
  pinned: boolean;
  kind?: string;
  isDirty?: boolean;
  isTemporary?: boolean;
};

type TabContextMenuProps = {
  contextMenu: TabContextMenuState;
  selectedContextTab: Tab | null;
  tabsLength: number;
  onClose: () => void;
  onPromoteTemporaryTab?: (tabId: string) => void;
  onTogglePinTab?: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onCloseOtherTabs?: (tabId: string) => void;
  onCloseAllTabs?: (tabId: string) => void;
  /** Agent-chat session id of the context tab; enables the copy-session-info items. */
  sessionId?: string;
  /** Resolves one agent transcript file path (supplied by the caller; agent-owned). */
  fetchAgentSessionFilePath?: (sessionId: string) => Promise<string>;
};

export function TabContextMenu({
  contextMenu,
  selectedContextTab,
  tabsLength,
  onClose,
  onPromoteTemporaryTab,
  onTogglePinTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseAllTabs,
  sessionId,
  fetchAgentSessionFilePath: fetchAgentSessionFilePathFromProps,
}: TabContextMenuProps) {
  const { t } = useTranslation();
  const keepOpenActionLabel = t("tabs.actions.keepOpen");
  const pinTabActionLabel = t("tabs.actions.pin");
  const unpinTabActionLabel = t("tabs.actions.unpin");
  const closeTabActionLabel = t("tabs.actions.close");
  const closeOthersActionLabel = t("tabs.actions.closeOthers");
  const closeAllActionLabel = t("tabs.actions.closeAll");
  const copySessionIdActionLabel = t("tabs.actions.copySessionId");
  const copySessionFilePathActionLabel = t("tabs.actions.copySessionFilePath");
  const open = Boolean(contextMenu);
  // null while resolving; "" when no transcript exists yet; the path once known.
  const [sessionFilePath, setSessionFilePath] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !sessionId || !fetchAgentSessionFilePathFromProps) {
      setSessionFilePath(null);
      return;
    }
    let cancelled = false;
    setSessionFilePath(null);
    fetchAgentSessionFilePathFromProps(sessionId)
      .then((filePath) => {
        if (!cancelled) {
          setSessionFilePath(filePath);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          console.error("Failed to resolve session file path", getErrorMessage(error));
          setSessionFilePath("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, sessionId, fetchAgentSessionFilePathFromProps]);

  return (
    <Menu
      open={open}
      onClose={onClose}
      disableRestoreFocus
      anchorReference="anchorPosition"
      anchorPosition={contextMenu ? { top: contextMenu.mouseY, left: contextMenu.mouseX } : undefined}
    >
      {selectedContextTab?.isTemporary && (
        <MenuItem
          onClick={() => {
            if (contextMenu?.tabId) {
              onPromoteTemporaryTab?.(contextMenu.tabId);
            }
            onClose();
          }}
        >
          {keepOpenActionLabel}
        </MenuItem>
      )}
      <MenuItem
        onClick={() => {
          if (contextMenu?.tabId) {
            onTogglePinTab?.(contextMenu.tabId);
          }
          onClose();
        }}
        disabled={!contextMenu || !onTogglePinTab}
      >
        {selectedContextTab?.pinned ? unpinTabActionLabel : pinTabActionLabel}
      </MenuItem>
      <MenuItem
        onClick={() => {
          if (contextMenu?.tabId) {
            onCloseTab(contextMenu.tabId);
          }
          onClose();
        }}
        disabled={!contextMenu || Boolean(selectedContextTab?.pinned)}
      >
        {closeTabActionLabel}
      </MenuItem>
      <MenuItem
        onClick={() => {
          if (contextMenu?.tabId) {
            onCloseOtherTabs?.(contextMenu.tabId);
          }
          onClose();
        }}
        disabled={!contextMenu || !onCloseOtherTabs || tabsLength <= 1}
      >
        {closeOthersActionLabel}
      </MenuItem>
      <MenuItem
        onClick={() => {
          if (contextMenu?.tabId) {
            onCloseAllTabs?.(contextMenu.tabId);
          }
          onClose();
        }}
        disabled={!contextMenu || !onCloseAllTabs || tabsLength === 0}
      >
        {closeAllActionLabel}
      </MenuItem>
      {sessionId && fetchAgentSessionFilePathFromProps && (
        <>
          <Divider sx={{ my: 0.5 }} />
          <MenuItem
            onClick={() => {
              // fire-and-forget: clipboard write is best-effort; copyToClipboard swallows errors internally.
              void copyToClipboard(sessionId);
              onClose();
            }}
            disabled={!contextMenu}
          >
            {copySessionIdActionLabel}
          </MenuItem>
          <MenuItem
            onClick={() => {
              // fire-and-forget: clipboard write is best-effort; copyToClipboard swallows errors internally.
              if (sessionFilePath) {
                void copyToClipboard(sessionFilePath);
              }
              onClose();
            }}
            disabled={!contextMenu || !sessionFilePath}
          >
            {copySessionFilePathActionLabel}
          </MenuItem>
        </>
      )}
    </Menu>
  );
}
