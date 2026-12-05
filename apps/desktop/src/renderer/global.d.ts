import type { DesktopBridge } from "@shared/contracts/desktopBridge/desktopBridge";

declare global {
  interface Window {
    desktop?: {
      platform: NodeJS.Platform;
      /** The per-project context link in each worktree, such as .my-context. */
      contextLinkName: string;
      /** Returns the absolute filesystem path for a File object from a drag-and-drop or input event. */
      getPathForFile: (file: File) => string;
    };
    __YISHAN__: DesktopBridge;
  }
}
