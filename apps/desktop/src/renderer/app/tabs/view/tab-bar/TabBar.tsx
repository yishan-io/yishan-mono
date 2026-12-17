import { Box } from "@mui/material";
import { TabBarItem } from "@renderer/ui/common/TabBarItem";
import { type MouseEvent, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { closePaneTab, selectPaneTab, toggleTabPinned } from "../../paneActions";
import { selectPaneTabs } from "../../state/paneSelectors";
import type { PaneLeaf } from "../../state/split-pane";
import type { Tab } from "../../state/tab-list";
import { tabStore } from "../../state/tabStore";
import { promoteTab } from "../../tabActions";
import { findTabKind } from "../../tabKinds";
import { CreateTabButton } from "./CreateTabButton";
import { HistoryButton } from "./HistoryButton";
import { RenameChatDialog } from "./RenameChatDialog";
import { SplitButton } from "./SplitButton";
import { TabMenu } from "./TabMenu";
import { useScrollToNewTab } from "./useScrollToNewTab";
import { useTabDrag } from "./useTabDrag";

type Props = { workspaceId: string; pane: PaneLeaf; focused: boolean };

type OpenMenu = { tab: Tab; position: { top: number; left: number } };

/** The tab strip of one pane. Pinned tabs stay at the left; only the others scroll. */
export function TabBar({ workspaceId, pane, focused }: Props) {
  const tabs = tabStore(useShallow((state) => selectPaneTabs(state, pane)));
  const { selectedTabId } = pane;
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [renamingChat, setRenamingChat] = useState<Tab | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const tabItemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const drag = useTabDrag(workspaceId, pane.id, tabs);
  useScrollToNewTab({ tabs, selectedTabId, containerRef: stripRef, tabItemRefs });

  const select = (tab: Tab) => selectPaneTab(workspaceId, pane.id, tab.id);

  const openMenu = (event: MouseEvent, tab: Tab) => {
    event.preventDefault();
    event.stopPropagation();
    if (tab.id !== selectedTabId) select(tab);
    setMenu({ tab, position: { top: event.clientY, left: event.clientX } });
  };

  /** Keeps a preview open; renames a chat. */
  const handleDoubleClick = (tab: Tab) => {
    if (tab.isPreview) {
      promoteTab(tab.id);
    } else if (tab.kind === "agent-chat") {
      if (tab.id !== selectedTabId) select(tab);
      setRenamingChat(tab);
    }
  };

  const renderTab = (tab: Tab) => (
    <TabBarItem
      key={tab.id}
      ref={(element: HTMLDivElement | null) => {
        tabItemRefs.current[tab.id] = element;
      }}
      tab={tab}
      icon={findTabKind(tab.kind)?.renderIcon?.({ key: tab.id, title: tab.title, icon: tab.icon })}
      trailing={findTabKind(tab.kind)?.renderTrailing?.({ key: tab.id })}
      active={tab.id === selectedTabId}
      focused={focused}
      onSelect={() => select(tab)}
      onDoubleClick={() => handleDoubleClick(tab)}
      onClose={() => closePaneTab(workspaceId, tab.id)}
      onUnpin={() => toggleTabPinned(tab.id)}
      onContextMenu={(event) => openMenu(event, tab)}
      {...drag.getTabProps(tab)}
    />
  );

  return (
    <Box sx={{ display: "flex", alignItems: "center", minWidth: 0, width: "100%", height: "100%" }}>
      <Box sx={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", height: "100%" }}>
        {tabs.filter((tab) => tab.pinned).map(renderTab)}
        <Box
          ref={stripRef}
          {...drag.stripProps}
          sx={{
            display: "flex",
            alignItems: "center",
            minWidth: 0,
            overflowX: "auto",
            overflowY: "hidden",
            gap: 0.25,
            pr: 0.5,
            height: "100%",
            scrollbarWidth: "none",
            msOverflowStyle: "none",
            "&::-webkit-scrollbar": { display: "none" },
          }}
        >
          {tabs.filter((tab) => !tab.pinned).map(renderTab)}
        </Box>
        {focused ? <CreateTabButton workspaceId={workspaceId} /> : null}
      </Box>
      {/* Only the focused pane offers new tabs, history and split; a click on another pane focuses it first. */}
      {focused ? <HistoryButton workspaceId={workspaceId} /> : null}
      {focused ? <SplitButton workspaceId={workspaceId} pane={pane} /> : null}
      {menu ? <TabMenu {...menu} onClose={() => setMenu(null)} /> : null}
      {renamingChat ? <RenameChatDialog tab={renamingChat} onClose={() => setRenamingChat(null)} /> : null}
    </Box>
  );
}
