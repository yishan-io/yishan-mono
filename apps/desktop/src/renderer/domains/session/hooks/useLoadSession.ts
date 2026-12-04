import { useEffect, useState } from "react";
import { loadSession } from "../queries/loadSession";
import { sessionStore } from "../state/sessionStore";

/** Loads the session at startup and after a login. */
export function useLoadSession() {
  const isLoading = sessionStore(
    ({ status, currentUser }) => status === "unknown" || (status === "signed-in" && !currentUser),
  );
  const [hasError, setHasError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt loads again.
  useEffect(() => {
    if (!isLoading) return;
    let disposed = false;
    setHasError(false);
    loadSession().catch((error) => {
      console.error("Failed to load the session", error);
      if (!disposed) setHasError(true);
    });
    return () => {
      disposed = true;
    };
  }, [isLoading, attempt]);

  return { isLoading, hasError, retry: () => setAttempt((count) => count + 1) };
}
