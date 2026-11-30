import type { Tab } from "@renderer/app/state/tabs";
import { Fragment, useCallback } from "react";
import { findTabKind } from "../../registry/tabKinds";

type TabContentRendererProps = {
  focusContentRequestKey: number;
};

type RenderTabContent = (tab: Tab, isSelected: boolean, isInActivePane: boolean) => React.ReactNode;

/** Returns a stable callback that renders the content panel for one workspace tab. */
export function useTabContentRenderer({ focusContentRequestKey }: TabContentRendererProps): RenderTabContent {
  return useCallback(
    (tab: Tab, isSelected: boolean, isInActivePane: boolean) => {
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

      return null;
    },
    [focusContentRequestKey],
  );
}
