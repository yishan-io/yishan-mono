import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import type { AppThemePreference } from "./themePreference";

export const DISPLAY_SETTINGS_STORE_STORAGE_KEY = "yishan-display-settings-store";

export type LinkTarget = "built-in" | "external";
export type MarkdownThemePreference = "inherit" | "light" | "dark";
export type MarkdownPreviewFontSize = "small" | "medium" | "large";
export type MarkdownPreviewWidth = "readable" | "full";
/** Selects whether agent-chat content is constrained to a readable column or spans its pane. */
export type AgentChatWidth = "fixed" | "full";

type DisplaySettingsPreferences = Pick<
  DisplaySettingsState,
  | "themePreference"
  | "markdownThemePreference"
  | "markdownPreviewFontSize"
  | "markdownPreviewWidth"
  | "isMarkdownOutlineVisible"
  | "linkTarget"
  | "agentChatWidth"
>;

export type DisplaySettingsState = {
  themePreference: AppThemePreference;
  markdownThemePreference: MarkdownThemePreference;
  markdownPreviewFontSize: MarkdownPreviewFontSize;
  markdownPreviewWidth: MarkdownPreviewWidth;
  isMarkdownOutlineVisible: boolean;
  linkTarget: LinkTarget;
  agentChatWidth: AgentChatWidth;

  setThemePreference: (preference: AppThemePreference) => void;
  setMarkdownThemePreference: (preference: MarkdownThemePreference) => void;
  setMarkdownPreviewFontSize: (size: MarkdownPreviewFontSize) => void;
  setMarkdownPreviewWidth: (width: MarkdownPreviewWidth) => void;
  setIsMarkdownOutlineVisible: (visible: boolean) => void;
  setLinkTarget: (target: LinkTarget) => void;
  setAgentChatWidth: (width: AgentChatWidth) => void;
};

/**
 * Stores persisted display preferences (theme, markdown preview, link-open
 * target). Moved from Workbench `layoutStore` (desktop6-adjust.md Target
 * State: Markdown, Theme, and Link preferences belong to Settings).
 */
export const displaySettingsStore = create<DisplaySettingsState>()(
  persist(
    immer((set) => ({
      themePreference: "system" as AppThemePreference,
      markdownThemePreference: "inherit" as MarkdownThemePreference,
      markdownPreviewFontSize: "medium" as MarkdownPreviewFontSize,
      markdownPreviewWidth: "readable" as MarkdownPreviewWidth,
      isMarkdownOutlineVisible: false,
      linkTarget: "built-in" as LinkTarget,
      agentChatWidth: "fixed" as AgentChatWidth,

      setThemePreference: (themePreference) => {
        set((state) => {
          state.themePreference = themePreference;
        });
      },
      setMarkdownThemePreference: (markdownThemePreference) => {
        set((state) => {
          state.markdownThemePreference = markdownThemePreference;
        });
      },
      setMarkdownPreviewFontSize: (markdownPreviewFontSize) => {
        set((state) => {
          state.markdownPreviewFontSize = markdownPreviewFontSize;
        });
      },
      setMarkdownPreviewWidth: (markdownPreviewWidth) => {
        set((state) => {
          state.markdownPreviewWidth = markdownPreviewWidth;
        });
      },
      setIsMarkdownOutlineVisible: (isMarkdownOutlineVisible) => {
        set((state) => {
          state.isMarkdownOutlineVisible = isMarkdownOutlineVisible;
        });
      },
      setLinkTarget: (linkTarget) => {
        set((state) => {
          state.linkTarget = linkTarget;
        });
      },
      setAgentChatWidth: (agentChatWidth) => {
        set((state) => {
          state.agentChatWidth = agentChatWidth;
        });
      },
    })),
    {
      name: DISPLAY_SETTINGS_STORE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state): DisplaySettingsPreferences => ({
        themePreference: state.themePreference,
        markdownThemePreference: state.markdownThemePreference,
        markdownPreviewFontSize: state.markdownPreviewFontSize,
        markdownPreviewWidth: state.markdownPreviewWidth,
        isMarkdownOutlineVisible: state.isMarkdownOutlineVisible,
        linkTarget: state.linkTarget,
        agentChatWidth: state.agentChatWidth,
      }),
    },
  ),
);
