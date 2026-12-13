import { useTranslation } from "react-i18next";
import { StyleSheet, TextInput } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

type Props = {
  value: string;
  onChange: (text: string) => void;
  disabled: boolean;
  /** The question's own hint; empty for the usual one. */
  placeholder: string;
  /** The text is the answer, instead of an option above. */
  isPicked?: boolean;
};

/** Takes the user's own answer to a question. */
export default function RequestTextInput({ value, onChange, disabled, placeholder, isPicked = false }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      editable={!disabled}
      multiline
      placeholder={placeholder || t("agentChat.askUser.customResponse")}
      placeholderTextColor={tokens.colors.textSecondary}
      style={[
        styles.input,
        {
          color: tokens.colors.textPrimary,
          borderColor: isPicked ? tokens.colors.primary : tokens.colors.borderDefault,
          backgroundColor: tokens.colors.backgroundSurface,
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
});
