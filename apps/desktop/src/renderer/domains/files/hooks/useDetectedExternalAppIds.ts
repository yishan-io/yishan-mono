import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import { useEffect, useState } from "react";
import type { ExternalAppId } from "../externalApps";

/** Resolves detected external-app ids from the desktop host bridge. */
export function useDetectedExternalAppIds(): readonly ExternalAppId[] | null | undefined {
  const [detectedExternalAppIds, setDetectedExternalAppIds] = useState<ExternalAppId[] | null | undefined>(undefined);

  useEffect(() => {
    let isCancelled = false;

    void (async () => {
      try {
        const detectedAppIds = await getDesktopHostBridge().listDetectedExternalAppIds();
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
