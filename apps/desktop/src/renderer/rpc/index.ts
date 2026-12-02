/** Public daemon transport and syntax-only preference API for concrete domain boundaries. */
export {
  request,
  call,
  subscribe,
  sendBinary,
  subscribeBinary,
  subscribeConnectionStatus,
  dispose,
  type RpcClientOptions,
  type DaemonRequest,
  type DaemonCall,
} from "./client";

export { PreferencesClient, preferencesClient, type PreferenceResult } from "./preferencesClient";
export type { DaemonNotification } from "./wire";
