import { Box, ButtonBase } from "@mui/material";
import type { RightPanel } from "@renderer/app/contracts/rightPanels";
import { layoutStore, selectRightPaneTab } from "@renderer/app/state/layoutStore";
import { useSelectedWorkspace } from "@renderer/domains/workspace";
import { PaneHeader } from "@renderer/ui/common/PaneHeader";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PanelDots } from "./PanelDots";
import { panelsOfTab, pickPanelId, RIGHT_PANE_TABS, type RightPaneTabId, rightPanels, tabOfPanel } from "./rightPanels";

/**
 * How much of the Progress column each panel takes: the task and the pull request keep a fixed share, the
 * changes take the rest. A workspace with only some of the panels gives the space to those.
 */
const PROGRESS_SECTION_FLEX: Record<string, string> = { tasks: "0 0 28%", changes: "1 1 0", pr: "0 0 34%" };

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
      <PaneHeader justifyContent="flex-start">
        <Box
          role="tablist"
          className="electron-webkit-app-region-no-drag"
          sx={{ display: "flex", alignItems: "center", gap: 2 }}
        >
          {RIGHT_PANE_TABS.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <ButtonBase
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => selectTab(tab.id)}
                sx={{
                  typography: "body2",
                  fontWeight: isActive ? 600 : 400,
                  color: isActive ? "text.primary" : "text.secondary",
                  display: "flex",
                  alignItems: "center",
                  gap: 0.75,
                  "&:hover": { color: "text.primary" },
                }}
              >
                {t(tab.labelKey)}
                <PanelDots panels={panelsOfTab(tab.id, gitCapable)} workspaceId={workspaceId} />
              </ButtonBase>
            );
          })}
        </Box>
      </PaneHeader>
      <Box sx={{ position: "relative", flex: 1, minHeight: 0 }}>
        <TabBody visible={activeTab === "progress"}>
          {progressPanels.map((panel, index) => (
            <Section
              key={panel.id}
              panel={panel}
              flex={progressPanels.length === 1 ? "1 1 0" : (PROGRESS_SECTION_FLEX[panel.id] ?? "1 1 0")}
              divided={index > 0}
              workspaceId={workspaceId}
              active={activeTab === "progress"}
            />
          ))}
        </TabBody>
        <TabBody visible={activeTab === "files"}>
          {panelsOfTab("files", gitCapable).map((panel) => (
            <Section
              key={panel.id}
              panel={panel}
              flex="1 1 0"
              divided={false}
              workspaceId={workspaceId}
              active={activeTab === "files"}
            />
          ))}
        </TabBody>
      </Box>
    </Box>
  );
}

function TabBody({ visible, children }: { visible: boolean; children: ReactNode }) {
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
      {children}
    </Box>
  );
}

type SectionProps = { panel: RightPanel; flex: string; divided: boolean; workspaceId: string; active: boolean };

/** One panel in a tab's column, with a hairline above it when it follows another. */
function Section({ panel, flex, divided, workspaceId, active }: SectionProps) {
  return (
    <Box
      data-testid={`right-panel-${panel.id}`}
      sx={{
        flex,
        minHeight: 0,
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        ...(divided ? { borderTop: 1, borderColor: "divider" } : {}),
      }}
    >
      {panel.render({ workspaceId, active })}
    </Box>
  );
}
