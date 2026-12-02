/** Public daemon transport: typed calls, notifications, binary frames and connection status. */
export { call, sendBinary, subscribe, subscribeBinary, subscribeConnectionStatus } from "./client";
export type { ConnectionStatus } from "./client";
export type { DaemonNotification } from "./wire";
