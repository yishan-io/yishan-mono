import { type ConnectionStatus, daemonClient } from "@renderer/transport/daemon";
import { useEffect, useState } from "react";

export function useDaemonConnectionMonitor(): ConnectionStatus {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

  useEffect(() => daemonClient.subscribeConnectionStatus(setStatus), []);

  return status;
}
