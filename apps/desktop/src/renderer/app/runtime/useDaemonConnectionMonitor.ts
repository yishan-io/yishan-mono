import { useEffect, useState } from "react";
import { subscribeDaemonConnectionStatus } from "../../domains/session";

type DaemonConnectionStatus = "connected" | "connecting" | "disconnected";

export function useDaemonConnectionMonitor(): DaemonConnectionStatus {
  const [status, setStatus] = useState<DaemonConnectionStatus>("connecting");

  useEffect(() => subscribeDaemonConnectionStatus(setStatus), []);

  return status;
}
