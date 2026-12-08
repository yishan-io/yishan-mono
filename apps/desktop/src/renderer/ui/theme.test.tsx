// @vitest-environment jsdom
import { Button, IconButton, TextField, ThemeProvider, Typography } from "@mui/material";
import { cleanup, render, screen } from "@testing-library/react";
import { LuBox } from "react-icons/lu";
import { SiGithub } from "react-icons/si";
import { afterEach, describe, expect, it } from "vitest";
import { LUCIDE_ICON_SELECTOR, createAppTheme } from "./theme";

afterEach(cleanup);

const style = (element: HTMLElement) => getComputedStyle(element);

describe("createAppTheme", () => {
  it("allows explicit medium controls to override the compact defaults", () => {
    render(
      <ThemeProvider theme={createAppTheme("light")}>
        <IconButton aria-label="compact icon" />
        <IconButton size="medium" aria-label="medium icon" />
        <TextField slotProps={{ htmlInput: { "aria-label": "compact text" } }} />
        <TextField size="medium" slotProps={{ htmlInput: { "aria-label": "medium text" } }} />
      </ThemeProvider>,
    );

    const compactIcon = style(screen.getByRole("button", { name: "compact icon" }));
    const mediumIcon = style(screen.getByRole("button", { name: "medium icon" }));
    expect(Number.parseFloat(mediumIcon.padding)).toBeGreaterThan(Number.parseFloat(compactIcon.padding));

    const compactText = style(screen.getByRole("textbox", { name: "compact text" }));
    const mediumText = style(screen.getByRole("textbox", { name: "medium text" }));
    expect(Number.parseFloat(mediumText.paddingTop)).toBeGreaterThan(Number.parseFloat(compactText.paddingTop));
  });

  it("makes a button neutral unless it names a color", () => {
    render(
      <ThemeProvider theme={createAppTheme("light")}>
        <Button>plain</Button>
        <Button color="primary">primary</Button>
      </ThemeProvider>,
    );

    expect(style(screen.getByRole("button", { name: "plain" })).color).not.toBe(
      style(screen.getByRole("button", { name: "primary" })).color,
    );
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

    expect(style(screen.getByRole("button", { name: "framed" })).borderColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(style(screen.getByRole("button", { name: "bare" })).borderColor).toBe("rgba(0, 0, 0, 0)");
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
        <Typography>body</Typography>
        <IconButton size="xs" aria-label="xs" />
        <IconButton aria-label="default" />
      </ThemeProvider>,
    );

    expect(style(screen.getByText("code")).fontFamily).not.toBe(style(screen.getByText("body")).fontFamily);
    const xs = Number.parseFloat(style(screen.getByRole("button", { name: "xs" })).padding);
    const normal = Number.parseFloat(style(screen.getByRole("button", { name: "default" })).padding);
    expect(xs).toBeLessThan(normal);
  });
});
