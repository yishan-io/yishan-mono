import { DaemonClient } from "@yishan-io/core/daemon";
import { openDaemonSocket } from "./connection";

/**
 * The one connection to the daemon. It opens its socket on the first call or
 * subscription, so module evaluation has no side effects.
 */
export const daemonClient = new DaemonClient({ openSocket: openDaemonSocket });
