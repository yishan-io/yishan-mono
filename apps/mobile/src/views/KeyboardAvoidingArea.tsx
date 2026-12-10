import { type ReactNode, useRef, useState } from "react";
import {
  type HostInstance,
  KeyboardAvoidingView,
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";

type KeyboardAvoidingAreaProps = {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

// KeyboardAvoidingView compares the keyboard's screen position with its own frame, which is
// relative to its parent, so the offset must be the parent's distance from the top of the window.
// Measuring it keeps the input above the keyboard whatever the header above it holds.
export default function KeyboardAvoidingArea({ style, children }: KeyboardAvoidingAreaProps) {
  const ref = useRef<HostInstance>(null);
  const [offset, setOffset] = useState(0);

  const measure = () => ref.current?.measureInWindow((_x, y) => setOffset(y));

  return (
    <View ref={ref} style={[styles.fill, style]} onLayout={measure}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={offset}
      >
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
