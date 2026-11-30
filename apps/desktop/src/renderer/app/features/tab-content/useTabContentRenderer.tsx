import { Box } from "@mui/material";
import { BrowserView } from "@renderer/domains/browser";
import type { WorkbenchTab } from "@renderer/domains/workbench";
import { Fragment, useCallback } from "react";
import { findTabKind } from "../../workbench/tabKinds";

type TabContentRendererProps = {
  focusContentRequestKey: number;
};

type RenderTabContent = (tab: WorkbenchTab, isSelected: boolean, isInActivePane: boolean) => React.ReactNode;

/** Returns a stable callback that renders the content panel for one workspace tab. */
export function useTabContentRenderer({ focusContentRequestKey }: TabContentRendererProps): RenderTabContent {
  return useCallback(
    (tab: WorkbenchTab, isSelected: boolean, isInActivePane: boolean) => {
      const shouldFocusContent = isSelected && isInActivePane;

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
    [focusContentRequestKey],
  );
}
