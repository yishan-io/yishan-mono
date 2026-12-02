import { type DaemonConnectionStatus, subscribeDaemonConnectionStatus } from "@renderer/transport/daemon/daemonEvents";
import { useEffect, useState } from "react";

export function useDaemonConnectionMonitor(): DaemonConnectionStatus {
  const [status, setStatus] = useState<DaemonConnectionStatus>("connecting");

  useEffect(() => subscribeDaemonConnectionStatus(setStatus), []);

  return status;
}
