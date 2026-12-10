import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import { BACKSPACE, KEY_ROW, MODIFIER_LABELS, controlCharacter, keyData } from "@/terminal/terminalKeys";
import { useThemeTokens } from "@/theme/useThemeTokens";

type Props = { isEnabled: boolean; onSend: (data: string) => void };

/**
 * The key row (ctrl, shift, esc, tab, arrows, backspace, enter) and a field that sends its text with enter. With ctrl
 * on, the next character typed is sent as ctrl+key; with shift on, the next key of the row is sent shifted. Backspace
 * in the empty field deletes in the shell.
 */
export default function TerminalInputBar({ isEnabled, onSend }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [isCtrl, setCtrl] = useState(false);
  const [isShift, setShift] = useState(false);

  const onChangeText = (next: string) => {
    if (!isCtrl || next.length <= text.length) {
      setText(next);
      return;
    }
    const control = controlCharacter(next.slice(text.length, text.length + 1));
    setCtrl(false);
    if (control) onSend(control);
  };
  const sendKey = (key: (typeof KEY_ROW)[number]) => {
    onSend(keyData(key, isShift));
    setShift(false);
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
        <ModifierKey
          label={MODIFIER_LABELS.ctrl}
          name={t("terminal.control")}
          isOn={isCtrl}
          isEnabled={isEnabled}
          onToggle={setCtrl}
        />
        <ModifierKey
          label={MODIFIER_LABELS.shift}
          name={t("terminal.shift")}
          isOn={isShift}
          isEnabled={isEnabled}
          onToggle={setShift}
        />
        {KEY_ROW.map((key) => (
          <Pressable
            key={key.label}
            onPress={() => sendKey(key)}
            disabled={!isEnabled}
            style={keyStyle}
            accessibilityRole="button"
            accessibilityLabel={key.data === BACKSPACE ? t("terminal.backspace") : undefined}
          >
            <Text style={keyText}>{key.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <TextInput
        value={text}
        onChangeText={onChangeText}
        onSubmitEditing={submit}
        onKeyPress={(event) => {
          if (isEnabled && text === "" && event.nativeEvent.key === "Backspace") onSend(BACKSPACE);
        }}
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

type ModifierProps = {
  label: string;
  name: string;
  isOn: boolean;
  isEnabled: boolean;
  onToggle: (isOn: boolean) => void;
};

/** A modifier key of the row: on for the next key, shown filled while on. */
function ModifierKey({ label, name, isOn, isEnabled, onToggle }: ModifierProps) {
  const tokens = useThemeTokens();
  return (
    <Pressable
      onPress={() => onToggle(!isOn)}
      disabled={!isEnabled}
      style={[
        styles.key,
        isOn
          ? { backgroundColor: tokens.colors.primary, borderColor: tokens.colors.primary }
          : { borderColor: tokens.colors.borderDefault, backgroundColor: tokens.colors.backgroundSurface },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: isOn }}
      accessibilityLabel={name}
    >
      <Text style={[styles.keyText, { color: isOn ? tokens.colors.backgroundSurface : tokens.colors.textPrimary }]}>
        {label}
      </Text>
    </Pressable>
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
