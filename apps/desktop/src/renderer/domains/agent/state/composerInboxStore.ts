import type { ComposerAttachment } from "@renderer/ui/agent/AttachmentBlock";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/**
 * Attachments sent to a chat from outside it (a page element picked in a
 * browser tab), waiting for the chat's composer to take them. The composer
 * owns its attachments; this only carries them across until it is mounted.
 */
export type ComposerInboxStoreState = {
  /** Waiting attachments by agent session id, oldest first. */
  pending: Record<string, ComposerAttachment[]>;
  push: (sessionId: string, attachments: ComposerAttachment[]) => void;
  /** The composer took the session's attachments. */
  clear: (sessionId: string) => void;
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
  })),
);
