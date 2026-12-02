import { Box } from "@mui/material";
import { keyframes } from "@mui/material/styles";

/** Braille spinner frames used for compact workspace progress animation. */
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const SPINNER_DURATION_MS = SPINNER_FRAMES.length * 80;

const advanceFrames = keyframes({ to: { transform: "translateY(-100%)" } });

type Props = {
  fontSize?: number;
};

/** CLI-style spinner for running work: a strip of frames moved one line at a time by CSS. */
export function CliSpinner({ fontSize = 11 }: Props) {
  return (
    <Box
      component="span"
      aria-hidden
      data-testid="cli-spinner"
      sx={{
        display: "inline-block",
        // Clips the frame strip only vertically: braille glyphs can be wider than 1ch.
        overflowX: "visible",
        overflowY: "clip",
        width: "1ch",
        height: "1.25em",
        lineHeight: 1.25,
        fontSize,
        fontFamily: '"SFMono-Regular", Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
        color: "warning.main",
        textAlign: "center",
        userSelect: "none",
      }}
    >
      <Box
        component="span"
        sx={{
          display: "block",
          whiteSpace: "pre",
          animation: `${advanceFrames} ${SPINNER_DURATION_MS}ms steps(${SPINNER_FRAMES.length}) infinite`,
        }}
      >
        {SPINNER_FRAMES.join("\n")}
      </Box>
    </Box>
  );
}
