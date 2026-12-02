import { type ConnectionStatus, subscribeConnectionStatus } from "@renderer/transport/daemon";
import { useEffect, useState } from "react";

export function useDaemonConnectionMonitor(): ConnectionStatus {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

  useEffect(() => subscribeConnectionStatus(setStatus), []);

  return status;
}
