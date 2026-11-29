import { useEffect, useState } from "react";
import { type DaemonConnectionStatus, subscribeDaemonConnectionStatus } from "../../events";

export function useDaemonConnectionMonitor(): DaemonConnectionStatus {
  const [status, setStatus] = useState<DaemonConnectionStatus>("connecting");

  useEffect(() => subscribeDaemonConnectionStatus(setStatus), []);

  return status;
}
