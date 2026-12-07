// @vitest-environment jsdom
import { Button, IconButton, TextField, ThemeProvider, Typography } from "@mui/material";
import { act, cleanup, render, screen } from "@testing-library/react";
import { LuBox } from "react-icons/lu";
import { SiGithub } from "react-icons/si";
import { afterEach, describe, expect, it } from "vitest";
import { LUCIDE_ICON_SELECTOR, createAppTheme } from "./theme";

afterEach(cleanup);

describe("createAppTheme", () => {
  it("draws a button's icon at 14px however large the button is", () => {
    render(
      <ThemeProvider theme={createAppTheme("light")}>
        <Button size="small" startIcon={<LuBox data-testid="small-start" />}>
          small
        </Button>
        <Button size="large" endIcon={<LuBox data-testid="large-end" />}>
          large
        </Button>
      </ThemeProvider>,
    );

    expect(getComputedStyle(screen.getByTestId("small-start")).fontSize).toBe("14px");
    expect(getComputedStyle(screen.getByTestId("large-end")).fontSize).toBe("14px");
  });

  it("keeps a focused field's outline at 1px", () => {
    render(
      <ThemeProvider theme={createAppTheme("light")}>
        <TextField slotProps={{ htmlInput: { "aria-label": "name" } }} />
      </ThemeProvider>,
    );
    const input = screen.getByRole("textbox", { name: "name" });
    act(() => input.focus());

    const outline = input.closest(".MuiOutlinedInput-root")?.querySelector(".MuiOutlinedInput-notchedOutline");
    expect(input.closest(".MuiOutlinedInput-root")?.classList).toContain("Mui-focused");
    expect(outline && getComputedStyle(outline).borderWidth).toBe("1px");
  });

  it("makes a button neutral unless it names a color", () => {
    render(
      <ThemeProvider theme={createAppTheme("light")}>
        <Button>plain</Button>
        <Button color="primary">primary</Button>
      </ThemeProvider>,
    );

    expect(screen.getByRole("button", { name: "plain" }).classList).toContain("MuiButton-colorInherit");
    expect(screen.getByRole("button", { name: "primary" }).classList).toContain("MuiButton-colorPrimary");
  });

  it("lets a neutral outlined button's own sx hide its outline", () => {
    render(
      <ThemeProvider theme={createAppTheme("light")}>
        <Button variant="outlined">framed</Button>
        <Button variant="outlined" sx={{ borderColor: "transparent" }}>
          bare
        </Button>
      </ThemeProvider>,
    );

    expect(getComputedStyle(screen.getByRole("button", { name: "framed" })).borderColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(screen.getByRole("button", { name: "bare" })).borderColor).toBe("rgba(0, 0, 0, 0)");
  });

  it("thins Lucide icons and leaves filled brand logos alone", () => {
    const theme = createAppTheme("light");
    render(
      <>
        <LuBox data-testid="lucide" />
        <SiGithub data-testid="brand" />
      </>,
    );

    expect(theme.components?.MuiCssBaseline?.styleOverrides).toEqual({ [LUCIDE_ICON_SELECTOR]: { strokeWidth: 1.5 } });
    expect(screen.getByTestId("lucide").matches(LUCIDE_ICON_SELECTOR)).toBe(true);
    expect(screen.getByTestId("brand").matches(LUCIDE_ICON_SELECTOR)).toBe(false);
  });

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
