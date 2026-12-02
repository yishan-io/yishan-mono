/** A live notification for one terminal session, as the renderer consumes it. */
export type TerminalStreamEvent =
  | {
      type: "output";
      sessionId: string;
      chunk: Uint8Array;
      nextIndex: number;
    }
  | {
      type: "exit";
      sessionId: string;
      exitCode?: number;
    };
