import { StyleSheet, View } from "react-native";

/** Three bars, the drawer's button. */
export default function MenuIcon({ color }: { color: string }) {
  return (
    <View style={styles.icon} accessibilityElementsHidden importantForAccessibility="no">
      <View style={[styles.bar, { backgroundColor: color }]} />
      <View style={[styles.bar, { backgroundColor: color }]} />
      <View style={[styles.bar, { backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 20, height: 14, justifyContent: "space-between" },
  bar: { height: 2, borderRadius: 1 },
});
