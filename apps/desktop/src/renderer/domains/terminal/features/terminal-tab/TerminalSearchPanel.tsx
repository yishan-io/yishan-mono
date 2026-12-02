import { Box, Portal } from "@mui/material";
import { FindBar } from "@renderer/ui/common/FindBar";
import type { ComponentProps, RefObject } from "react";
import { useLayoutEffect, useState } from "react";

type Props = ComponentProps<typeof FindBar> & {
  anchorRef: RefObject<HTMLElement | null>;
};

/** Find bar at the terminal's top right corner, above the terminal's own fixed layer. */
export function TerminalSearchPanel({ anchorRef, ...findBarProps }: Props) {
  const [position, setPosition] = useState({ top: 8, left: 8 });

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) {
      return;
    }

    const updatePosition = (): void => {
      const rect = anchor.getBoundingClientRect();
      setPosition({
        top: rect.top + 8,
        left: rect.right - 12,
      });
    };

    updatePosition();

    const resizeObserver = new ResizeObserver(() => {
      updatePosition();
    });
    resizeObserver.observe(anchor);

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [anchorRef]);

  return (
    <Portal>
      <Box
        sx={{
          position: "fixed",
          top: position.top,
          left: position.left,
          transform: "translateX(-100%)",
          zIndex: (theme) => theme.zIndex.modal,
        }}
      >
        <FindBar {...findBarProps} />
      </Box>
    </Portal>
  );
}
