import { Box, ButtonBase } from "@mui/material";
import { RightPaneActionsSlot, type RightPanel, RightPaneOverlaySlot } from "@renderer/app/contracts/rightPanels";
import { layoutStore, selectRightPaneTab } from "@renderer/app/state/layoutStore";
import { useSelectedWorkspace } from "@renderer/domains/workspace";
import { PaneHeader } from "@renderer/ui/common/PaneHeader";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PanelDots } from "./PanelDots";
import { ProgressStep } from "./ProgressStep";
import { panelsOfTab, pickPanelId, RIGHT_PANE_TABS, type RightPaneTabId, rightPanels, tabOfPanel } from "./rightPanels";

/**
 * How much of the Progress column each panel takes: the tasks and the pull request what they need, up to a cap,
 * the changes the rest, so the pull request sits at the bottom. A workspace with only some panels fills with those.
 */
const PROGRESS_SECTION_SIZE: Record<string, { flex: string; maxHeight?: string }> = {
  tasks: { flex: "0 1 auto", maxHeight: "40%" },
  changes: { flex: "1 1 0" },
  pr: { flex: "0 1 auto", maxHeight: "45%" },
};

const FILL = { flex: "1 1 0" };

/**
 * The right pane: two text tabs, Progress and Files, over their panels. Progress stacks a workspace's task,
 * changes and pull request in one column; Files shows the tree. Every panel stays mounted while hidden.
 * Broken workspaces never show it (MainPane hides it).
 */
export function RightPane() {
  const { t } = useTranslation();
  const { workspaceId, isGit: gitCapable } = useSelectedWorkspace();
  const activePanelId = layoutStore((state) => selectRightPaneTab(state, workspaceId));
  // A folder project only has the panels that do not need git: fall back when the selection is a git-only panel.
  const activeTab = tabOfPanel(pickPanelId(rightPanels, activePanelId, gitCapable));
  const progressPanels = panelsOfTab("progress", gitCapable);
  const [actionSlots, setActionSlots] = useState<Partial<Record<RightPaneTabId, HTMLElement | null>>>({});
  // Stable refs: a new callback every render would set the slot to null and back each time.
  const slotRefs = useMemo(
    () =>
      Object.fromEntries(
        RIGHT_PANE_TABS.map((tab) => [
          tab.id,
          (element: HTMLElement | null) =>
            setActionSlots((slots) => (slots[tab.id] === element ? slots : { ...slots, [tab.id]: element })),
        ]),
      ),
    [],
  );

  const selectTab = (tabId: RightPaneTabId) => {
    if (tabId === activeTab) return;
    const [first] = panelsOfTab(tabId, gitCapable);
    if (first) layoutStore.getState().setRightPaneTab(workspaceId, first.id);
  };

  return (
    <Box
      data-testid="dashboard-sidebar"
      sx={{ display: "flex", flexDirection: "column", width: "100%", minWidth: 0, height: "100%", overflow: "hidden" }}
    >
      <PaneHeader justifyContent="flex-start" bgcolor="background.default">
        <Box
          role="tablist"
          className="electron-webkit-app-region-no-drag"
          sx={{ display: "flex", alignItems: "center", gap: 0.25 }}
        >
          {RIGHT_PANE_TABS.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <ButtonBase
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => selectTab(tab.id)}
                // The same soft pill as the main pane's tabs.
                sx={{
                  typography: "body2",
                  height: 28,
                  px: 1,
                  borderRadius: 1,
                  color: isActive ? "text.primary" : "text.secondary",
                  bgcolor: isActive ? "action.selected" : "transparent",
                  display: "flex",
                  alignItems: "center",
                  gap: 0.75,
                  transition: "background-color 120ms ease",
                  "&:hover": { bgcolor: isActive ? "action.selected" : "action.hover", color: "text.primary" },
                }}
              >
                {t(tab.labelKey)}
                <PanelDots panels={panelsOfTab(tab.id, gitCapable)} workspaceId={workspaceId} />
              </ButtonBase>
            );
          })}
        </Box>
        <Box sx={{ flex: 1 }} />
        {RIGHT_PANE_TABS.map((tab) => (
          <Box
            key={tab.id}
            ref={slotRefs[tab.id]}
            data-testid={`right-pane-actions-${tab.id}`}
            className="electron-webkit-app-region-no-drag"
            sx={{ display: tab.id === activeTab ? "flex" : "none", alignItems: "center" }}
          />
        ))}
      </PaneHeader>
      <Box sx={{ position: "relative", flex: 1, minHeight: 0 }}>
        <TabBody visible={activeTab === "progress"} actionsSlot={actionSlots.progress}>
          {progressPanels.map((panel, index) => (
            <ProgressStep
              key={panel.id}
              panel={panel}
              size={progressPanels.length === 1 ? FILL : (PROGRESS_SECTION_SIZE[panel.id] ?? FILL)}
              first={index === 0}
              last={index === progressPanels.length - 1}
              workspaceId={workspaceId}
              active={activeTab === "progress"}
            />
          ))}
        </TabBody>
        <TabBody visible={activeTab === "files"} actionsSlot={actionSlots.files}>
          {panelsOfTab("files", gitCapable).map((panel) => (
            <Section
              key={panel.id}
              panel={panel}
              size={FILL}
              workspaceId={workspaceId}
              active={activeTab === "files"}
            />
          ))}
        </TabBody>
      </Box>
    </Box>
  );
}

type TabBodyProps = { visible: boolean; actionsSlot?: HTMLElement | null; children: ReactNode };

/** One tab's panels; their header actions go to the tab's slot in the tab row, a full view over all of them. */
function TabBody({ visible, actionsSlot = null, children }: TabBodyProps) {
  const [overlaySlot, setOverlaySlot] = useState<HTMLElement | null>(null);
  return (
    <Box
      sx={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        visibility: visible ? "visible" : "hidden",
        zIndex: visible ? 1 : 0,
        minWidth: 0,
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      <RightPaneOverlaySlot.Provider value={overlaySlot}>
        <RightPaneActionsSlot.Provider value={actionsSlot}>{children}</RightPaneActionsSlot.Provider>
      </RightPaneOverlaySlot.Provider>
      {/* Hidden while no panel puts anything in it. */}
      <Box
        ref={setOverlaySlot}
        data-testid="right-pane-overlay"
        sx={{
          position: "absolute",
          inset: 0,
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
          bgcolor: "background.default",
          "&:empty": { display: "none" },
        }}
      />
    </Box>
  );
}

type SectionProps = {
  panel: RightPanel;
  size: { flex: string; maxHeight?: string };
  workspaceId: string;
  active: boolean;
};

/** One panel filling a tab's column. */
function Section({ panel, size, workspaceId, active }: SectionProps) {
  return (
    <Box
      data-testid={`right-panel-${panel.id}`}
      sx={{
        ...size,
        minHeight: 0,
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {panel.render({ workspaceId, active })}
    </Box>
  );
}
