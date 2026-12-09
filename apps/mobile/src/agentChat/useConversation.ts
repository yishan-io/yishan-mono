import { useEffect, useRef, useState } from "react";

import { type ConversationUpdate, type ConversationWatch, watchConversation } from "@/agentChat/conversationActions";

const LOADING: ConversationUpdate = { transcript: null, error: null };

/** Follows a ys conversation while the view is shown. */
export function useConversation(sessionId: string): ConversationUpdate & { loadEarlier: () => void } {
  const [update, setUpdate] = useState<ConversationUpdate>(LOADING);
  const watch = useRef<ConversationWatch | null>(null);

  useEffect(() => {
    setUpdate(LOADING);
    const current = watchConversation(sessionId, setUpdate);
    watch.current = current;
    return () => {
      current.dispose();
      watch.current = null;
    };
  }, [sessionId]);

  return {
    ...update,
    loadEarlier: () => {
      watch.current?.loadEarlier().catch((error: unknown) => console.warn(error));
    },
  };
}
