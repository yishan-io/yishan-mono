import { createContext, useCallback, useContext } from "react";

export type RegisterPaneContent = (paneId: string, element: HTMLDivElement | null) => void;

const PaneContentContext = createContext<RegisterPaneContent>(() => {});

export const PaneContentProvider = PaneContentContext.Provider;

/** The ref of the box a pane leaves free for the content of its selected tab. */
export function usePaneContentRef(paneId: string) {
  const register = useContext(PaneContentContext);
  return useCallback((element: HTMLDivElement | null) => register(paneId, element), [register, paneId]);
}
