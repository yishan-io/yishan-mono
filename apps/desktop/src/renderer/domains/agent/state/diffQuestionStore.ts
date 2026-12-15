import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/** The question panel beside one diff tab. */
export type DiffQuestionPanel = {
  isOpen: boolean;
  /** The lines a new question is about, while it is being written. */
  draft: SideQuestionQuote | null;
  /** The chat the user chose to ask; unset, the workspace's chat used last is asked. */
  chosenSessionId?: string;
};

export type DiffQuestionStoreState = {
  /** By diff tab key. Nothing is persisted. */
  panels: Record<string, DiffQuestionPanel>;
  /** Opens the panel with a new question about the quote. */
  startQuestion: (diffKey: string, quote: SideQuestionQuote) => void;
  discardQuestion: (diffKey: string) => void;
  close: (diffKey: string) => void;
  chooseChat: (diffKey: string, sessionId: string) => void;
};

/** The question panels of the open diff tabs. */
export const diffQuestionStore = create<DiffQuestionStoreState>()(
  immer((set) => {
    const change = (diffKey: string, recipe: (panel: DiffQuestionPanel) => void) =>
      set((state) => {
        const panel = state.panels[diffKey];
        if (panel) recipe(panel);
      });
    return {
      panels: {},
      startQuestion: (diffKey, quote) =>
        set((state) => {
          state.panels[diffKey] = { ...state.panels[diffKey], isOpen: true, draft: quote };
        }),
      discardQuestion: (diffKey) =>
        change(diffKey, (panel) => {
          panel.draft = null;
        }),
      close: (diffKey) =>
        change(diffKey, (panel) => {
          panel.isOpen = false;
          panel.draft = null;
        }),
      chooseChat: (diffKey, sessionId) =>
        change(diffKey, (panel) => {
          panel.chosenSessionId = sessionId;
        }),
    };
  }),
);
