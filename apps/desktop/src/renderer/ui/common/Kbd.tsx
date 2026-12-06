import { Box } from "@mui/material";

type Props = {
  /** The shortcut as shown, such as "⇧⌘A" or "Ctrl+Shift+A". */
  children: string;
  /** "inherit" on a colored surface such as a contained button; secondary text otherwise. */
  color?: "secondary" | "inherit";
};

/**
 * A keyboard shortcut shown next to the action it triggers. Hidden from assistive technology, which reads the
 * action's own label; the shortcut is a visual hint.
 */
export function Kbd({ children, color = "secondary" }: Props) {
  return (
    <Box
      component="kbd"
      aria-hidden="true"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        alignSelf: "center",
        flexShrink: 0,
        fontFamily: "inherit",
        fontSize: "0.75rem",
        // ⌘, ⇧ and ↵ sit off the text's middle at a normal line height; a one-line box centers them.
        lineHeight: 1,
        letterSpacing: "0.05em",
        whiteSpace: "nowrap",
        color: color === "inherit" ? "inherit" : "text.secondary",
        opacity: color === "inherit" ? 0.7 : 1,
      }}
    >
      {children}
    </Box>
  );
}
