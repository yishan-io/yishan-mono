import type { Terminal } from "@xterm/xterm";

const MAX_PENDING_BYTES = 4 * 1024 * 1024;

export type TerminalWriteQueue = {
  write: (chunk: Uint8Array) => void;
  /** Accepts output again after an overflow. */
  clear: () => void;
};

/**
 * Writes live output to xterm, which queues it itself but without a useful bound. Past the bound
 * everything is dropped until `clear()`, because a gap would corrupt the screen; `onOverflow` runs
 * once xterm has caught up.
 */
export function createTerminalWriteQueue(
  terminal: Pick<Terminal, "write">,
  onOverflow: () => void,
): TerminalWriteQueue {
  let pendingBytes = 0;
  let hasOverflowed = false;

  return {
    write: (chunk) => {
      if (hasOverflowed) return;
      if (pendingBytes > 0 && pendingBytes + chunk.byteLength > MAX_PENDING_BYTES) {
        hasOverflowed = true;
        return;
      }
      pendingBytes += chunk.byteLength;
      terminal.write(chunk, () => {
        pendingBytes -= chunk.byteLength;
        if (hasOverflowed && pendingBytes === 0) onOverflow();
      });
    },
    clear: () => {
      hasOverflowed = false;
    },
  };
}
