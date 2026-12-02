import type { AppThemeMode } from "@renderer/ui/theme";

export const THEME_CARD_LAYOUT = {
  width: 224,
  outerPadding: 1,
  previewGap: 1,
  titleBarHeight: 22,
  bodyHeight: 94,
  sidebarWidth: "36%",
  textLineHeight: 3,
  bubbleRadius: 1.1,
  bubbleGap: 0.45,
  chatPadX: 0.55,
  chatPadY: 0.55,
} as const;

/**
 * Resolves one palette used by the mini app-window preview for a specific theme mode.
 */
export function resolveThemePreviewPalette(mode: AppThemeMode) {
  if (mode === "dark") {
    return {
      frameBorder: "#414754",
      frameBg: "#31363f",
      titleBarBg: "#2e333c",
      titleBarText: "#e7ebf0",
      sidebarBg: "#2e333c",
      sidebarBorder: "#414754",
      orgPillBg: "#31363f",
      orgPillBorder: "#414754",
      repoSelectedBg: "rgba(221, 226, 233, 0.08)",
      repoPrimary: "#e7ebf0",
      repoSecondary: "#8d96a3",
      mainBg: "#292e36",
      mainBorder: "#414754",
      toolbarBg: "#2e333c",
      toolbarText: "#8d96a3",
      agentBubble: "#383e48",
      userBubble: "rgba(221, 226, 233, 0.08)",
      agentText: "#e7ebf0",
      userText: "#e7ebf0",
      inputBarBg: "#31363f",
      inputBarText: "#8d96a3",
    } as const;
  }

  return {
    frameBorder: "#d8dde4",
    frameBg: "#ffffff",
    titleBarBg: "#f5f6f8",
    titleBarText: "#566761",
    sidebarBg: "#f5f6f8",
    sidebarBorder: "#d8dde4",
    orgPillBg: "#ffffff",
    orgPillBorder: "#d8dde4",
    repoSelectedBg: "#eceff3",
    repoPrimary: "#41504b",
    repoSecondary: "#7b8c87",
    mainBg: "#ffffff",
    mainBorder: "#d8dde4",
    toolbarBg: "#f5f6f8",
    toolbarText: "#566761",
    agentBubble: "#f3f4f6",
    userBubble: "#ffd99a",
    agentText: "#41504b",
    userText: "#8b5207",
    inputBarBg: "#f5f6f8",
    inputBarText: "#7b8c87",
  } as const;
}
