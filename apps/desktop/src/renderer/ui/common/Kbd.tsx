import { Box } from "@mui/material";

type Props = {
  /** The shortcut as one label, such as "⇧⌘A" or "Ctrl+Shift+A", or as its keys, such as ["⇧", "⌘", "A"]. */
  children: string | readonly string[];
  /** "inherit" on a colored surface such as a contained button; secondary text otherwise. */
  color?: "secondary" | "inherit";
};

/**
 * A keyboard shortcut shown next to the action it triggers, one small keycap per key. Hidden from assistive
 * technology, which reads the action's own label; the shortcut is a visual hint.
 */
export function Kbd({ children, color = "secondary" }: Props) {
  const keys = typeof children === "string" ? splitShortcutKeys(children) : children;
  return (
    <Box
      component="kbd"
      aria-hidden="true"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        alignSelf: "center",
        gap: 0.25,
        flexShrink: 0,
        fontFamily: "inherit",
        color: color === "inherit" ? "inherit" : "text.secondary",
      }}
    >
      {keys.map((key, index) => (
        <Box
          // Keys repeat only in odd bindings; the position keeps them apart.
          // biome-ignore lint/suspicious/noArrayIndexKey: a shortcut's keys are a fixed, ordered list
          key={index}
          component="span"
          sx={{
            minWidth: 18,
            height: 18,
            px: 0.5,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 0.5,
            // A tint of the text color reads on light, dark and colored surfaces alike.
            bgcolor: "color-mix(in srgb, currentColor 12%, transparent)",
            fontSize: "0.6875rem",
            fontWeight: 500,
            // ⌘, ⇧ and ↵ sit off the text's middle at a normal line height; a one-line box centers them.
            lineHeight: 1,
          }}
        >
          {key}
        </Box>
      ))}
    </Box>
  );
}

const MAC_MODIFIERS = /[⌘⇧⌥⌃]/;

/** "⇧⌘A" → ["⇧", "⌘", "A"]; "⌘F12" → ["⌘", "F12"]; "Ctrl+Shift+A" → ["Ctrl", "Shift", "A"]; "Ctrl++" → ["Ctrl", "+"]. */
export function splitShortcutKeys(label: string): string[] {
  // macOS labels run modifier symbols together, then the key; other platforms join keys with "+".
  if (MAC_MODIFIERS.test(label)) return label.match(/[⌘⇧⌥⌃]|[^⌘⇧⌥⌃]+/g) ?? [label];
  return label.split(/\+(?=.)/);
}
