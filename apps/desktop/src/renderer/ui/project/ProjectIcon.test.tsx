// @vitest-environment jsdom

import { ThemeProvider, createTheme } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProjectIcon } from "./ProjectIcon";

function colorIn(mode: "light" | "dark", color: string): string {
  render(
    <ThemeProvider theme={createTheme({ palette: { mode } })}>
      <ProjectIcon icon="bot" color={color} testId={`icon-${mode}`} />
    </ThemeProvider>,
  );
  return getComputedStyle(screen.getByTestId(`icon-${mode}`)).color;
}

describe("ProjectIcon", () => {
  it("draws the chosen color as is on a light theme and lighter on a dark one", () => {
    expect(colorIn("light", "#7C3AED")).toBe("rgb(124, 58, 237)");
    // lighten(#7C3AED, 0.4) moves each channel 40% toward white.
    expect(colorIn("dark", "#7C3AED")).toBe("rgb(176, 136, 244)");
  });
});
