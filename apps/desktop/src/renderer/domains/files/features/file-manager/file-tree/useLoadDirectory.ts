import { useCallback, useState } from "react";

/** Loads directories on demand and tracks which ones are still loading. */
export function useLoadDirectory(onEnsurePathLoaded?: (path: string) => void | Promise<void>) {
  const [loadingPaths, setLoadingPaths] = useState<Set<string>>(new Set());

  const loadDirectory = useCallback(
    (path: string) => {
      const result = onEnsurePathLoaded?.(path);
      if (!(result instanceof Promise)) return;

      setLoadingPaths((previous) => new Set([...previous, path]));
      const settle = () => {
        setLoadingPaths((previous) => {
          const next = new Set(previous);
          next.delete(path);
          return next;
        });
      };
      // The listing owner reports real failures; consume both branches here.
      result.then(settle, settle);
    },
    [onEnsurePathLoaded],
  );

  return { loadingPaths, loadDirectory };
}
