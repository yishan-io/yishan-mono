import { Box } from "@mui/material";
import { BrowserView } from "@renderer/domains/browser";
import { FileDiffViewer, MultiFileDiffViewer, openWorkspaceFile } from "@renderer/domains/files";
import { diffTabContentStore } from "@renderer/domains/git";
import { TabPanel } from "@renderer/domains/workbench";
import type { WorkbenchTab } from "@renderer/domains/workbench";
import { Fragment, useCallback } from "react";
import { findTabKind } from "../../workbench/tabKinds";

type TabContentRendererProps = {
  focusContentRequestKey: number;
};

type RenderTabContent = (tab: WorkbenchTab, isSelected: boolean, isInActivePane: boolean) => React.ReactNode;

/** Returns a stable callback that renders the content panel for one workspace tab. */
export function useTabContentRenderer({ focusContentRequestKey }: TabContentRendererProps): RenderTabContent {
  // Diff content lives in the Git module; the renderer subscribes here so content updates re-render the tab.
  const diffTabContents = diffTabContentStore((state) => state.byTabId);

  return useCallback(
    (tab: WorkbenchTab, isSelected: boolean, isInActivePane: boolean) => {
      const shouldFocusContent = isSelected && isInActivePane;
      const diffContent = diffTabContents[tab.id];

      const def = findTabKind(tab.kind);
      if (def) {
        // The tab follows a Domain session: the Domain renders it from the session.
        return (
          <Fragment key={tab.id}>
            {def.render(tab.id, {
              focusRequestKey: shouldFocusContent ? focusContentRequestKey : 0,
              active: isSelected,
            })}
          </Fragment>
        );
      }

      if (tab.kind === "diff") {
        const openFileFromDiff = (filePath: string) =>
          openWorkspaceFile({ workspaceId: tab.workspaceId, path: filePath, preview: true });
        if (diffContent?.files && diffContent.files.length > 0) {
          return (
            <TabPanel key={tab.id} active={isSelected}>
              <MultiFileDiffViewer files={diffContent.files} onOpenFile={openFileFromDiff} />
            </TabPanel>
          );
        }

        return (
          <TabPanel key={tab.id} active={isSelected}>
            <FileDiffViewer
              filePath={tab.data.path}
              oldContent={diffContent?.oldContent ?? ""}
              newContent={diffContent?.newContent ?? ""}
              onOpenFile={openFileFromDiff}
            />
          </TabPanel>
        );
      }

      if (tab.kind === "browser") {
        return (
          <Box
            key={tab.id}
            sx={{
              position: "absolute",
              inset: 0,
              display: isSelected ? "flex" : "none",
              flexDirection: "column",
            }}
          >
            <BrowserView tabId={tab.id} initialUrl={tab.data.url} />
          </Box>
        );
      }

      return null;
    },
    [focusContentRequestKey, diffTabContents],
  );
}
