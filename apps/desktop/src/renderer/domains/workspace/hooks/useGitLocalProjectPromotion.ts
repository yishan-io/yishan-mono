import { useEffect, useRef } from "react";
import { createGitLocalProjectPromotionRuntime } from "../runtime/gitLocalProjectPromotionRuntime";
import { useIsProjectsLoaded } from "../state/projectLookups";

/** Mounts git-local project promotion for the workspace view lifetime. */
export function useGitLocalProjectPromotion(): void {
  const isProjectsLoaded = useIsProjectsLoaded();
  const runtimeRef = useRef<ReturnType<typeof createGitLocalProjectPromotionRuntime> | null>(null);
  if (runtimeRef.current === null) {
    runtimeRef.current = createGitLocalProjectPromotionRuntime();
  }

  useEffect(() => {
    if (!isProjectsLoaded) {
      return;
    }
    return runtimeRef.current?.start();
  }, [isProjectsLoaded]);
}
