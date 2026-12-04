import { type Preference, toFields } from "@renderer/domains/preferences";

const THEMES = ["inherit", "light", "dark"] as const;
const FONT_SIZES = ["small", "medium", "large"] as const;
const WIDTHS = ["readable", "full"] as const;

export type MarkdownTheme = (typeof THEMES)[number];
export type MarkdownFontSize = (typeof FONT_SIZES)[number];
export type MarkdownWidth = (typeof WIDTHS)[number];

type MarkdownSettings = {
  theme: MarkdownTheme;
  fontSize: MarkdownFontSize;
  width: MarkdownWidth;
  isOutlineVisible: boolean;
};

/** How Markdown files are shown. */
export const markdownPreference: Preference<MarkdownSettings> = {
  key: "markdown.settings",
  parse: (stored) => {
    const { theme, fontSize, width, isOutlineVisible } = toFields(stored);
    return {
      theme: THEMES.find((value) => value === theme) ?? "inherit",
      fontSize: FONT_SIZES.find((value) => value === fontSize) ?? "medium",
      width: WIDTHS.find((value) => value === width) ?? "readable",
      isOutlineVisible: isOutlineVisible === true,
    };
  },
};
