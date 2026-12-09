import { daemonClient } from "@renderer/transport/daemon";
import { createTerminalStreams } from "@yishan-io/core/daemon";

export {
  isSessionNotFoundError,
  type TerminalStreamHandlers,
  type TerminalSubscription,
} from "@yishan-io/core/daemon";

/** Terminal input, output and size over the desktop's daemon connection. */
export const { writeTerminalInput, resizeTerminal, subscribeTerminalOutput } = createTerminalStreams(daemonClient);
