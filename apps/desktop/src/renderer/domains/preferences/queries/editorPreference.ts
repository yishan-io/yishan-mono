import { CODE_THEME_FAMILIES, type CodeThemeFamilyId } from "@renderer/ui/codeThemes";
import { TYPOGRAPHY_TOKENS } from "@yishan-io/design-tokens";
import { type Preference, toFields } from "../preference";

const { editorFontSizeMinPx: MIN_FONT_SIZE, editorFontSizeMaxPx: MAX_FONT_SIZE } = TYPOGRAPHY_TOKENS;

type EditorSettings = { codeTheme: CodeThemeFamilyId; fontSize: number; wordWrap: boolean };

/** How code is shown in editors, diffs and chats. */
export const editorPreference: Preference<EditorSettings> = {
  key: "editor.settings",
  parse: (stored) => {
    const { codeTheme, fontSize, wordWrap } = toFields(stored);
    return {
      codeTheme: CODE_THEME_FAMILIES.find(({ id }) => id === codeTheme)?.id ?? "yishan",
      fontSize:
        typeof fontSize === "number" ? Math.round(Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, fontSize))) : 13,
      wordWrap: wordWrap !== false,
    };
  },
};
