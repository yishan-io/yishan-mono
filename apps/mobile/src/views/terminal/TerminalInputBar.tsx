import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import { KEY_ROW, controlCharacter } from "@/terminal/terminalKeys";
import { useThemeTokens } from "@/theme/useThemeTokens";

type Props = { isEnabled: boolean; onSend: (data: string) => void };

/**
 * The key row (esc, tab, ctrl, arrows, enter) and a field that sends its text
 * with enter. With ctrl on, the next character typed is sent as ctrl+key.
 */
export default function TerminalInputBar({ isEnabled, onSend }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [isCtrl, setCtrl] = useState(false);

  const onChangeText = (next: string) => {
    if (!isCtrl || next.length <= text.length) {
      setText(next);
      return;
    }
    const control = controlCharacter(next.slice(text.length, text.length + 1));
    setCtrl(false);
    if (control) onSend(control);
  };
  const submit = () => {
    onSend(`${text}\r`);
    setText("");
  };

  const keyStyle = [
    styles.key,
    { borderColor: tokens.colors.borderDefault, backgroundColor: tokens.colors.backgroundSurface },
  ];
  const keyText = [styles.keyText, { color: tokens.colors.textPrimary }];
  return (
    <View
      style={[styles.bar, { borderTopColor: tokens.colors.secondary, backgroundColor: tokens.colors.backgroundApp }]}
    >
      <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={styles.keys}>
        <Pressable
          onPress={() => setCtrl(!isCtrl)}
          disabled={!isEnabled}
          style={[
            keyStyle,
            isCtrl ? { backgroundColor: tokens.colors.primary, borderColor: tokens.colors.primary } : null,
          ]}
          accessibilityRole="button"
          accessibilityState={{ selected: isCtrl }}
          accessibilityLabel={t("terminal.control")}
        >
          <Text style={[keyText, isCtrl ? { color: tokens.colors.backgroundSurface } : null]}>ctrl</Text>
        </Pressable>
        {KEY_ROW.map((key) => (
          <Pressable
            key={key.label}
            onPress={() => onSend(key.data)}
            disabled={!isEnabled}
            style={keyStyle}
            accessibilityRole="button"
          >
            <Text style={keyText}>{key.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <TextInput
        value={text}
        onChangeText={onChangeText}
        onSubmitEditing={submit}
        editable={isEnabled}
        submitBehavior="submit"
        returnKeyType="send"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        placeholder={isCtrl ? t("terminal.ctrlPlaceholder") : t("terminal.placeholder")}
        placeholderTextColor={tokens.colors.textSecondary}
        style={[
          styles.input,
          {
            color: tokens.colors.textPrimary,
            borderColor: tokens.colors.borderDefault,
            backgroundColor: tokens.colors.backgroundSurface,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8, gap: 6 },
  keys: { gap: 6 },
  key: {
    minWidth: 44,
    height: 36,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  keyText: { fontFamily: MONO_FONT, fontSize: 14 },
  input: { height: 40, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontFamily: MONO_FONT, fontSize: 14 },
});
