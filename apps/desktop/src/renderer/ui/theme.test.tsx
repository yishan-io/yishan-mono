// @vitest-environment jsdom
import { IconButton, TextField, ThemeProvider, Typography } from "@mui/material";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createAppTheme } from "./theme";

afterEach(cleanup);

describe("createAppTheme", () => {
  it("styles the mono text variant and the xs control sizes", () => {
    render(
      <ThemeProvider theme={createAppTheme("light")}>
        <Typography variant="mono">code</Typography>
        <Typography color="textSecondary">hint</Typography>
        <IconButton size="xs" aria-label="xs" />
        <IconButton aria-label="default" />
        <TextField size="xs" placeholder="search" />
      </ThemeProvider>,
    );

    expect(getComputedStyle(screen.getByText("code")).fontFamily).toContain("JetBrains Mono");
    expect(getComputedStyle(screen.getByText("hint")).color).not.toBe(getComputedStyle(screen.getByText("code")).color);
    expect(getComputedStyle(screen.getByRole("button", { name: "xs" })).padding).toBe("3px");
    expect(getComputedStyle(screen.getByRole("button", { name: "default" })).padding).toBe("5px");
    // jsdom ignores selector specificity, so read the emitted rule instead of the computed style.
    const css = [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join("\n");
    expect(css).toMatch(/\.css-[\w-]+ \.MuiInputBase-input \{[^}]*padding-top: 4px/);
  });
});
