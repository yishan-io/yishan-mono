import { Box, IconButton } from "@mui/material";
import { TabBarItem } from "@renderer/ui/common/TabBarItem";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuClock, LuColumns2, LuPlus } from "react-icons/lu";
import { CreateTabMenu, SplitPaneMenu } from "./TabBarCreateMenus";
import { TabContextMenu } from "./TabBarMenus";
import { TabRenameDialog } from "./TabRenameDialog";
import { useCreateTabOptions } from "./useCreateTabOptions";
import { useScrollNewTabIntoView } from "./useScrollNewTabIntoView";
import { useTabDragDrop } from "./useTabDragDrop";
import { useTabRename } from "./useTabRename";

type Tab = {
  id: string;
  title: string;
  pinned: boolean;
  kind?: string;
  isDirty?: boolean;
  isTemporary?: boolean;
  /** Present for agent tabs: the Pi session id. */
  sessionId?: string;
};

export type TabBarCreateOption = "browser" | "terminal" | "agent-chat" | "whiteboard";

type TabBarProps = {
  tabs: Tab[];
  selectedTabId: string;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onCloseOtherTabs?: (tabId: string) => void;
  onCloseAllTabs?: (tabId: string) => void;
  onTogglePinTab?: (tabId: string) => void;
  onReorderTab?: (draggedTabId: string, targetTabId: string, position: "before" | "after") => void;
  onCreateTab: (option: TabBarCreateOption) => void;
  onPromoteTemporaryTab?: (tabId: string) => void;
  getTabIcon?: (tab: Tab) => ReactNode;
  disabled?: boolean;
  /** Called when a tab drag starts - useful for enabling split drop zones. */
  onTabDragStart?: (tabId: string) => void;
  /** Called when a tab drag ends. */
  onTabDragEnd?: () => void;
  /** Called when the user renames a tab (inline edit committed). */
  onRenameTab?: (tabId: string, title: string) => void;
  /** When false, the active tab left border shows grey instead of primary color. */
  focused?: boolean;
  /** Called when the user clicks "Split Right". Only shown when provided. */
  onSplitRight?: () => void;
  /** Called when the user clicks "Split Down". Only shown when provided. */
  onSplitDown?: () => void;
  /** Called when the user clicks the session history button. */
  onHistoryClick?: (event: React.MouseEvent<HTMLElement>) => void;
  /** Resolves one agent transcript file path for the tab context menu (supplied by the caller). */
  fetchAgentSessionFilePath?: (sessionId: string) => Promise<string>;
};

/**
 * Renders the workspace tab strip with pinned and unpinned tab groups.
 *
 * Pinned tabs are rendered in a fixed left group while only unpinned tabs
 * participate in horizontal scrolling.
 */
export function TabBar({
  tabs,
  selectedTabId,
  onSelectTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseAllTabs,
  onTogglePinTab,
  onReorderTab,
  onCreateTab,
  onPromoteTemporaryTab,
  getTabIcon,
  disabled,
  onTabDragStart,
  onTabDragEnd,
  onRenameTab,
  focused = true,
  onSplitRight,
  onSplitDown,
  onHistoryClick,
  fetchAgentSessionFilePath,
}: TabBarProps) {
  const { t } = useTranslation();
  const untitledLabel = t("tabs.untitled");
  const newTabLabel = t("tabs.new");
  const createMenuLabel = t("tabs.createMenu.label");
  const unpinTabActionLabel = t("tabs.actions.unpin");
  const closeTabActionLabel = t("tabs.actions.close");

  const [contextMenu, setContextMenu] = useState<{
    mouseX: number;
    mouseY: number;
    tabId: string;
  } | null>(null);
  const [createMenuAnchor, setCreateMenuAnchor] = useState<HTMLElement | null>(null);
  const [splitMenuAnchor, setSplitMenuAnchor] = useState<HTMLElement | null>(null);

  const scrollableTabsContainerRef = useRef<HTMLDivElement | null>(null);
  const tabItemRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // ─── Drag & drop state ─────────────────────────────────────────────────────

  const canDragTabs = Boolean(onReorderTab) && !disabled;
  const {
    draggedTabId,
    dropTarget,
    resetDragState,
    handleTabDragStart,
    handleTabDragOver,
    handleTabDrop,
    handleTabsContainerDragOver,
    handleTabsContainerDrop,
  } = useTabDragDrop({ tabs, canDragTabs, onReorderTab, onTabDragStart, onTabDragEnd });

  const {
    renamingTab,
    beginRename: handleBeginRename,
    saveRename,
    cancelRename,
  } = useTabRename({
    selectedTabId,
    onSelectTab,
    onRenameTab,
  });

  useScrollNewTabIntoView({ tabs, selectedTabId, containerRef: scrollableTabsContainerRef, tabItemRefs });

  const createOptions = useCreateTabOptions();

  // ─── Context menu ─────────────────────────────────────────────────────────

  const closeContextMenu = () => {
    setContextMenu(null);
  };

  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>, tab: Tab) => {
    event.preventDefault();
    event.stopPropagation();
    if (tab.id !== selectedTabId) {
      onSelectTab(tab.id);
    }
    setContextMenu({
      mouseX: event.clientX,
      mouseY: event.clientY,
      tabId: tab.id,
    });
  };

  const selectedContextTab = contextMenu ? (tabs.find((tab) => tab.id === contextMenu.tabId) ?? null) : null;

  // ─── Tab item renderer ────────────────────────────────────────────────────

  const renderTabItem = (tab: Tab) => (
    <TabBarItem
      key={tab.id}
      tab={tab}
      active={tab.id === selectedTabId}
      canDrag={canDragTabs}
      draggedTabId={draggedTabId}
      dropTarget={dropTarget}
      focused={focused}
      untitledLabel={untitledLabel}
      unpinTabActionLabel={unpinTabActionLabel}
      closeTabActionLabel={closeTabActionLabel}
      getTabIcon={getTabIcon}
      onSelectTab={onSelectTab}
      onCloseTab={onCloseTab}
      onTogglePinTab={onTogglePinTab}
      onPromoteTemporaryTab={onPromoteTemporaryTab}
      onBeginRename={onRenameTab ? handleBeginRename : undefined}
      onContextMenu={handleContextMenu}
      onDragStart={handleTabDragStart}
      onDragOver={handleTabDragOver}
      onDrop={handleTabDrop}
      onDragEnd={resetDragState}
      itemRef={(element) => {
        tabItemRefs.current[tab.id] = element;
      }}
    />
  );

  // ─── Render ───────────────────────────────────────────────────────────────

  const pinnedTabs = tabs.filter((tab) => tab.pinned);
  const unpinnedTabs = tabs.filter((tab) => !tab.pinned);

  return (
    <Box sx={{ display: "flex", alignItems: "center", minWidth: 0, width: "100%", height: "100%" }}>
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          height: "100%",
        }}
      >
        {pinnedTabs.map(renderTabItem)}
        <Box
          ref={scrollableTabsContainerRef}
          onDragOver={handleTabsContainerDragOver}
          onDrop={handleTabsContainerDrop}
          sx={{
            display: "flex",
            alignItems: "center",
            minWidth: 0,
            overflowX: "auto",
            overflowY: "hidden",
            pr: 0.5,
            height: "100%",
            scrollbarWidth: "none",
            msOverflowStyle: "none",
            "&::-webkit-scrollbar": {
              display: "none",
            },
          }}
        >
          {unpinnedTabs.map(renderTabItem)}
        </Box>
        <IconButton
          aria-label={newTabLabel}
          onClick={(event) => setCreateMenuAnchor(event.currentTarget)}
          disabled={disabled}
          sx={{ flexShrink: 0, alignSelf: "center" }}
        >
          <LuPlus size={16} />
        </IconButton>
      </Box>
      {onHistoryClick && (
        <IconButton
          aria-label="Session history"
          onClick={onHistoryClick}
          disabled={disabled}
          sx={{ flexShrink: 0, alignSelf: "center", color: "text.secondary" }}
        >
          <LuClock size={16} />
        </IconButton>
      )}
      {(onSplitRight || onSplitDown) && (
        <IconButton
          aria-label="Split pane"
          onClick={(event) => setSplitMenuAnchor(event.currentTarget)}
          disabled={disabled || !selectedTabId}
          sx={{ flexShrink: 0, alignSelf: "center", color: "text.secondary" }}
        >
          <LuColumns2 size={16} />
        </IconButton>
      )}

      <CreateTabMenu
        anchorEl={createMenuAnchor}
        onClose={() => setCreateMenuAnchor(null)}
        options={createOptions}
        disabled={disabled}
        createMenuLabel={createMenuLabel}
        onCreateTab={onCreateTab}
      />

      <SplitPaneMenu
        anchorEl={splitMenuAnchor}
        onClose={() => setSplitMenuAnchor(null)}
        disabled={disabled}
        selectedTabId={selectedTabId}
        onSplitRight={onSplitRight}
        onSplitDown={onSplitDown}
      />

      <TabContextMenu
        contextMenu={contextMenu}
        selectedContextTab={selectedContextTab}
        tabsLength={tabs.length}
        onClose={closeContextMenu}
        onPromoteTemporaryTab={onPromoteTemporaryTab}
        onTogglePinTab={onTogglePinTab}
        onCloseTab={onCloseTab}
        onCloseOtherTabs={onCloseOtherTabs}
        onCloseAllTabs={onCloseAllTabs}
        sessionId={selectedContextTab?.sessionId}
        fetchAgentSessionFilePath={fetchAgentSessionFilePath}
      />

      {renamingTab ? (
        <TabRenameDialog title={renamingTab.title || untitledLabel} onSave={saveRename} onClose={cancelRename} />
      ) : null}
    </Box>
  );
}
