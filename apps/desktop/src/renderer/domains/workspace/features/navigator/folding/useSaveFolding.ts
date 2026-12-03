import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect, useRef } from "react";
import { getProjectListPreferences, setProjectListPreferences } from "../../../daemon/projectListPreferences";

const SAVE_DELAY_MS = 500;
const LOAD_RETRY_BASE_MS = 1000;
const LOAD_RETRY_MAX_MS = 8000;

type PendingSave = { organizationId: string; foldedProjectIds: string[] };

/**
 * Loads the folded projects from the daemon and saves the user's changes.
 *
 * - Loading retries until the daemon answers. Nothing is saved before that, so a cold
 *   boot never overwrites the saved value; changes made meanwhile are replaced by it.
 * - Saves are debounced. A pending one is sent on unmount and before the window unloads,
 *   and dropped when the organization changes.
 */
export function useSaveFolding(
  organizationId: string,
  foldedProjectIds: string[],
  setFoldedProjectIds: (foldedProjectIds: string[]) => void,
): void {
  /** What the daemon holds, serialized; null until it is loaded. */
  const savedRef = useRef<string | null>(null);
  const pendingRef = useRef<PendingSave | null>(null);

  useEffect(() => {
    savedRef.current = null;
    pendingRef.current = null;
    setFoldedProjectIds([]);
    if (!organizationId) return;

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const load = async (attempt: number) => {
      try {
        const { by_project } = await getProjectListPreferences(organizationId);
        if (cancelled) return;
        savedRef.current = JSON.stringify(by_project.foldedProjectIds);
        setFoldedProjectIds(by_project.foldedProjectIds);
      } catch (error) {
        console.error("Failed to load project list preferences", getErrorMessage(error));
        if (cancelled) return;
        const delay = Math.min(LOAD_RETRY_BASE_MS * 2 ** attempt, LOAD_RETRY_MAX_MS);
        retryTimer = setTimeout(() => void load(attempt + 1), delay);
      }
    };

    void load(0);

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
    };
  }, [organizationId, setFoldedProjectIds]);

  useEffect(() => {
    const serialized = JSON.stringify(foldedProjectIds);
    if (savedRef.current === null || serialized === savedRef.current) {
      pendingRef.current = null;
      return;
    }

    const pending = { organizationId, foldedProjectIds };
    pendingRef.current = pending;
    const timer = setTimeout(() => {
      savedRef.current = serialized;
      pendingRef.current = null;
      void save(pending);
    }, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [foldedProjectIds, organizationId]);

  useEffect(() => {
    const flush = () => {
      const pending = pendingRef.current;
      pendingRef.current = null;
      if (pending) void save(pending);
    };

    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, []);
}

/** A failed save is dropped: the list keeps its state, and the next change saves all of it. */
async function save({ organizationId, foldedProjectIds }: PendingSave): Promise<void> {
  try {
    await setProjectListPreferences(organizationId, { version: 1, by_project: { foldedProjectIds } });
  } catch (error) {
    console.error("Failed to persist project list preferences", getErrorMessage(error));
  }
}
