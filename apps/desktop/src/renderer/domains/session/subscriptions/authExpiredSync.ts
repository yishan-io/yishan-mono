import { onAuthExpired } from "@renderer/transport/rest/client";
import { sessionStore } from "../state/sessionStore";

/** Marks the cloud account expired when the API refuses its token and it cannot be refreshed. */
export function startAuthExpiredSync(): () => void {
  return onAuthExpired(() => {
    if (sessionStore.getState().status === "signed-in") sessionStore.getState().expire();
  });
}
