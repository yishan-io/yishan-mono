import type { ReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import { Platform, StyleSheet } from "react-native";

export const MONO_FONT = Platform.select({ ios: "Menlo", default: "monospace" });

/** The Markdown styles for one theme. */
export function createMarkdownStyles(tokens: ReactNativeThemeTokens) {
  const { colors } = tokens;
  return StyleSheet.create({
    paragraph: { color: colors.textPrimary, fontSize: 15, lineHeight: 23 },
    heading: { color: colors.textPrimary, fontWeight: "700", lineHeight: 26 },
    strong: { fontWeight: "700" },
    emphasis: { fontStyle: "italic" },
    delete: { textDecorationLine: "line-through" },
    link: { color: colors.tag.blue, textDecorationLine: "underline" },
    inlineCode: { fontFamily: MONO_FONT, fontSize: 13, backgroundColor: colors.codeBackground },
    codeBlock: { backgroundColor: colors.codeBackground, borderRadius: 8, padding: 10 },
    codeText: { fontFamily: MONO_FONT, fontSize: 12, lineHeight: 18, color: colors.textPrimary },
    quote: { borderLeftWidth: 3, borderLeftColor: colors.borderDefault, paddingLeft: 10, gap: 8 },
    listItem: { flexDirection: "row", gap: 6 },
    bullet: { color: colors.textSecondary, fontSize: 15, lineHeight: 23, minWidth: 16 },
    listItemBody: { flex: 1, gap: 6 },
    rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderDefault },
    block: { gap: 10 },
  });
}

export type MarkdownStyles = ReturnType<typeof createMarkdownStyles>;

export const HEADING_SIZES: Record<number, number> = { 1: 21, 2: 19, 3: 17 };
