import type { SessionSummary } from "@shared/contracts/generated/daemon";

/** A live notification for one terminal session, as the renderer consumes it. */
export type TerminalStreamEvent =
  | {
      type: "output";
      sessionId: string;
      chunk: string | Uint8Array;
      nextIndex: number;
    }
  | {
      type: "exit";
      sessionId: string;
      exitCode?: number;
    };

/** A session lifecycle notification pushed on the `terminal.sessions` stream. */
export type TerminalSessionLifecycleEvent = {
  type: "session.started" | "session.exited" | "session.updated";
  session: SessionSummary;
};
