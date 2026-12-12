import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";

export const SIDE_QUESTION_PANEL_STORAGE_KEY = "yishan-side-question-panel";
export const DEFAULT_SIDE_QUESTION_PANEL_WIDTH = 380;
export const MIN_SIDE_QUESTION_PANEL_WIDTH = 280;

/** How one chat's side question panel is shown. */
export type SideQuestionPanel = {
  isOpen: boolean;
  /** A new question is being written; `quote` is what it is about. */
  draft: { quote: SideQuestionQuote | null } | null;
  /** When the panel was last closed, to tell which answers arrived since. */
  closedAt?: number;
  /** Items the user expanded or collapsed, by id; the others follow the default. */
  expanded: Record<string, boolean>;
};

const CLOSED_PANEL: SideQuestionPanel = { isOpen: false, draft: null, expanded: {} };

export type SideQuestionPanelStoreState = {
  /** The width of every chat's panel. Persisted. */
  width: number;
  panels: Record<string, SideQuestionPanel>;

  open: (sessionId: string) => void;
  close: (sessionId: string) => void;
  /** Opens the panel with an empty question, about `quote` if there is one. */
  startQuestion: (sessionId: string, quote?: SideQuestionQuote) => void;
  discardQuestion: (sessionId: string) => void;
  /** Opens the panel on a question that was just asked. */
  showAsked: (sessionId: string, sideQuestionId: string) => void;
  setExpanded: (sessionId: string, sideQuestionId: string, isExpanded: boolean) => void;
  setWidth: (width: number) => void;
};

/** A chat's panel; closed until it is opened. */
export function selectSideQuestionPanel(
  state: Pick<SideQuestionPanelStoreState, "panels">,
  sessionId: string,
): SideQuestionPanel {
  return state.panels[sessionId] ?? CLOSED_PANEL;
}

/** The side question panels of the open chats. */
export const sideQuestionPanelStore = create<SideQuestionPanelStoreState>()(
  persist(
    immer((set) => {
      const change = (sessionId: string, recipe: (panel: SideQuestionPanel) => void) =>
        set((state) => {
          state.panels[sessionId] ??= { isOpen: false, draft: null, expanded: {} };
          recipe(state.panels[sessionId]);
        });
      return {
        width: DEFAULT_SIDE_QUESTION_PANEL_WIDTH,
        panels: {},

        open: (sessionId) =>
          change(sessionId, (panel) => {
            panel.isOpen = true;
          }),
        close: (sessionId) =>
          change(sessionId, (panel) => {
            panel.isOpen = false;
            panel.closedAt = Date.now();
          }),
        startQuestion: (sessionId, quote) =>
          change(sessionId, (panel) => {
            panel.isOpen = true;
            panel.draft = { quote: quote ?? null };
          }),
        discardQuestion: (sessionId) =>
          change(sessionId, (panel) => {
            panel.draft = null;
          }),
        showAsked: (sessionId, sideQuestionId) =>
          change(sessionId, (panel) => {
            panel.isOpen = true;
            panel.expanded[sideQuestionId] = true;
          }),
        setExpanded: (sessionId, sideQuestionId, isExpanded) =>
          change(sessionId, (panel) => {
            panel.expanded[sideQuestionId] = isExpanded;
          }),
        setWidth: (width) => {
          set({ width: Math.max(MIN_SIDE_QUESTION_PANEL_WIDTH, Math.round(width)) });
        },
      };
    }),
    {
      name: SIDE_QUESTION_PANEL_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ width: state.width }),
    },
  ),
);
