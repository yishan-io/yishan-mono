import { create } from "zustand";

/** A request to show one message of a chat; `nonce` repeats a jump to the same message. */
export type TranscriptJump = { tabId: string; messageId: string; nonce: number };

type TranscriptJumpStoreState = {
  jump: TranscriptJump | null;
  /** Shows a message the chat has loaded: its transcript scrolls to it and marks it. */
  requestJump: (tabId: string, messageId: string) => void;
};

let nonce = 0;

/** Lets another part of a chat, such as the points list, scroll the transcript to a message. */
export const transcriptJumpStore = create<TranscriptJumpStoreState>()((set) => ({
  jump: null,
  requestJump: (tabId, messageId) => {
    nonce += 1;
    set({ jump: { tabId, messageId, nonce } });
  },
}));
