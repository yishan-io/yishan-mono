import { defaultContextLinkName } from "@shared/contracts/desktopBridge/contextLink";

export function getRendererPlatform(): NodeJS.Platform {
  return window.desktop?.platform ?? "darwin";
}

/** The per-project context link in each worktree: .my-context, or the development home's .dev-context. */
export function getContextLinkName(): string {
  const desktop = typeof window === "undefined" ? undefined : window.desktop;
  return desktop?.contextLinkName ?? defaultContextLinkName;
}
