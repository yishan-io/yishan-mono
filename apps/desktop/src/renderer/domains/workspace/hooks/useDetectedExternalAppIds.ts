import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import type { ExternalAppId } from "@shared/external-apps/externalApps";
import { useEffect, useState } from "react";

/** Resolves detected external-app ids from the desktop host bridge. */
export function useDetectedExternalAppIds(): readonly ExternalAppId[] | null | undefined {
  const [detectedExternalAppIds, setDetectedExternalAppIds] = useState<ExternalAppId[] | null | undefined>(undefined);

  useEffect(() => {
    let isCancelled = false;

    void (async () => {
      try {
        const detectedAppIds = await getDesktopHostBridge().apps.list();
        if (isCancelled) {
          return;
        }

        setDetectedExternalAppIds(detectedAppIds);
      } catch {
        if (!isCancelled) {
          setDetectedExternalAppIds(null);
        }
      }
    })();

    return () => {
      isCancelled = true;
    };
  }, []);

  return detectedExternalAppIds;
}
