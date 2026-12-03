import { Box } from "@mui/material";
import { type ReactNode, useEffect, useRef, useState } from "react";

const HIGHLIGHT_MS = 1800;

type Props = {
  /** The settings search asked for this row. */
  focused: boolean;
  children: ReactNode;
};

/** A settings row that scrolls into view and lights up briefly when the settings search asks for it. */
export function FocusableRow({ focused, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [isHighlighted, setIsHighlighted] = useState(false);

  useEffect(() => {
    if (!focused) return;
    ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    setIsHighlighted(true);
    const timeoutId = window.setTimeout(() => setIsHighlighted(false), HIGHLIGHT_MS);
    return () => {
      window.clearTimeout(timeoutId);
      setIsHighlighted(false);
    };
  }, [focused]);

  return (
    <Box
      ref={ref}
      sx={{
        borderRadius: 1,
        scrollMarginTop: 24,
        backgroundColor: isHighlighted ? "action.hover" : "transparent",
        transition: "background-color 220ms ease",
      }}
    >
      {children}
    </Box>
  );
}
