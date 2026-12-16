import type { ComposerAttachment } from "@renderer/ui/agent/AttachmentBlock";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/**
 * Attachments and text sent to a chat from outside its composer (a page element
 * picked in a browser tab, a side answer), waiting for the composer to take them.
 * The composer owns its attachments and draft; this only carries them across until
 * it is mounted.
 */
export type ComposerInboxStoreState = {
  /** Waiting attachments by agent session id, oldest first. */
  pending: Record<string, ComposerAttachment[]>;
  push: (sessionId: string, attachments: ComposerAttachment[]) => void;
  /** The composer took the session's attachments. */
  clear: (sessionId: string) => void;
  /** Text waiting to be added to the draft, by agent session id, oldest first. */
  pendingText: Record<string, string[]>;
  pushText: (sessionId: string, text: string) => void;
  /** The composer took the session's text. */
  clearText: (sessionId: string) => void;
  /** Sessions whose composer should take the focus, with the caret at the end, once it has its text. */
  focusRequested: Record<string, true>;
  requestFocus: (sessionId: string) => void;
  /** The composer took the focus. */
  clearFocus: (sessionId: string) => void;
};

export const composerInboxStore = create<ComposerInboxStoreState>()(
  immer((set) => ({
    pending: {},
    push: (sessionId, attachments) => {
      if (attachments.length === 0) return;
      set((state) => {
        state.pending[sessionId] = [...(state.pending[sessionId] ?? []), ...attachments];
      });
    },
    clear: (sessionId) => {
      set((state) => {
        delete state.pending[sessionId];
      });
    },
    pendingText: {},
    pushText: (sessionId, text) => {
      set((state) => {
        state.pendingText[sessionId] = [...(state.pendingText[sessionId] ?? []), text];
      });
    },
    clearText: (sessionId) => {
      set((state) => {
        delete state.pendingText[sessionId];
      });
    },
    focusRequested: {},
    requestFocus: (sessionId) => {
      set((state) => {
        state.focusRequested[sessionId] = true;
      });
    },
    clearFocus: (sessionId) => {
      set((state) => {
        delete state.focusRequested[sessionId];
      });
    },
  })),
);
