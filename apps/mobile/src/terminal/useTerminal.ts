import { useEffect, useMemo, useRef, useState } from "react";

import { type TerminalUpdate, type TerminalWatch, watchTerminal } from "@/terminal/terminalActions";

const CONNECTING: TerminalUpdate = { lines: [], status: "connecting", error: null };

/** Follows a daemon terminal while the view is shown. */
export function useTerminal(sessionId: string): TerminalUpdate & Pick<TerminalWatch, "send" | "resize"> {
  const [update, setUpdate] = useState<TerminalUpdate>(CONNECTING);
  const watch = useRef<TerminalWatch | null>(null);

  useEffect(() => {
    setUpdate(CONNECTING);
    const current = watchTerminal(sessionId, setUpdate);
    watch.current = current;
    return () => {
      current.dispose();
      watch.current = null;
    };
  }, [sessionId]);

  const actions = useMemo(
    () => ({
      send: (data: string) => watch.current?.send(data),
      resize: (cols: number, rows: number) => watch.current?.resize(cols, rows),
    }),
    [],
  );
  return { ...update, ...actions };
}
