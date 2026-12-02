import { getDesktopHostBridge } from "@renderer/transport/host/hostBridge";
import { useEffect, useState } from "react";

/** Tracks whether the host window is fullscreen, re-checking on window resize. */
export function useIsFullscreen() {
  const [isFullscreenDisplayMode, setIsFullscreenDisplayMode] = useState(false);

  useEffect(() => {
    let isDisposed = false;
    /** Syncs one fullscreen snapshot from the host window state. */
    const syncFullscreenState = async () => {
      try {
        const isFullscreen = await getDesktopHostBridge().window.isFullscreen();
        if (!isDisposed) {
          setIsFullscreenDisplayMode(isFullscreen);
        }
      } catch {
        if (!isDisposed) {
          setIsFullscreenDisplayMode(false);
        }
      }
    };

    const handleWindowResize = () => {
      void syncFullscreenState();
    };

    void syncFullscreenState();
    window.addEventListener("resize", handleWindowResize);

    return () => {
      isDisposed = true;
      window.removeEventListener("resize", handleWindowResize);
    };
  }, []);

  return isFullscreenDisplayMode;
}
