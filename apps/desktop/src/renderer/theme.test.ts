// @vitest-environment jsdom

import {
  Button as MuiButton,
  IconButton as MuiIconButton,
  TextField as MuiTextField,
  ThemeProvider as MuiThemeProvider,
  ToggleButton as MuiToggleButton,
} from "@mui/material";
import { cleanup, render, screen } from "@testing-library/react";
import { createMuiThemeOptions } from "@yishan-io/design-tokens/v1/mui";
import { Fragment, createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createAppTheme } from "./ui/theme";

afterEach(() => {
  cleanup();
});

describe("createAppTheme", () => {
  it("keeps compact control policy out of the shared token options", () => {
    const sharedOptions = createMuiThemeOptions("light");

    expect("defaultProps" in sharedOptions.components.MuiIconButton).toBe(false);
    expect("MuiTextField" in sharedOptions.components).toBe(false);
  });

  it.each(["light", "dark"] as const)("uses compact IconButton and TextField defaults in %s mode", (mode) => {
    const theme = createAppTheme(mode);

    expect(theme.components?.MuiIconButton?.defaultProps?.size).toBe("small");
    expect(theme.components?.MuiTextField?.defaultProps?.size).toBe("small");
  });

  it("allows explicit medium controls to override the compact defaults", () => {
    render(
      createElement(
        MuiThemeProvider,
        { theme: createAppTheme("light") },
        createElement(
          Fragment,
          null,
          createElement(MuiIconButton, { "aria-label": "compact icon" }),
          createElement(MuiIconButton, { size: "medium", "aria-label": "medium icon" }),
          createElement(MuiTextField, { "aria-label": "compact text" }),
          createElement(MuiTextField, { size: "medium", "aria-label": "medium text" }),
        ),
      ),
    );

    const [compactTextFieldInput, mediumTextFieldInput] = screen.getAllByRole("textbox");
    const compactTextFieldRoot = compactTextFieldInput?.closest(".MuiInputBase-root");
    const mediumTextFieldRoot = mediumTextFieldInput?.closest(".MuiInputBase-root");

    expect(screen.getByRole("button", { name: "compact icon" }).classList).toContain("MuiIconButton-sizeSmall");
    expect(screen.getByRole("button", { name: "medium icon" }).classList).not.toContain("MuiIconButton-sizeSmall");
    expect(compactTextFieldRoot?.classList).toContain("MuiInputBase-sizeSmall");
    expect(mediumTextFieldRoot?.classList).not.toContain("MuiInputBase-sizeSmall");
  });

  it("draws medium buttons as tall as a field and small ones as a toolbar control", () => {
    render(
      createElement(
        MuiThemeProvider,
        { theme: createAppTheme("light") },
        createElement(MuiButton, { variant: "contained", color: "primary" }, "Medium"),
        createElement(MuiButton, { size: "small" }, "Small"),
      ),
    );

    const medium = getComputedStyle(screen.getByRole("button", { name: "Medium" }));
    const small = getComputedStyle(screen.getByRole("button", { name: "Small" }));
    expect([medium.height, medium.paddingTop]).toEqual(["32px", "0px"]);
    expect([small.height, small.paddingTop]).toEqual(["28px", "0px"]);
  });

  it("draws a small toggle button as tall as a field", () => {
    render(
      createElement(
        MuiThemeProvider,
        { theme: createAppTheme("light") },
        createElement(MuiToggleButton, { value: "7d", size: "small" }, "7D"),
      ),
    );
    const style = getComputedStyle(screen.getByRole("button", { name: "7D" }));
    expect([style.height, style.fontSize]).toEqual(["32px", "0.875rem"]);
  });

  it("draws every small-capitals label as one overline style", () => {
    const { overline } = createAppTheme("light").typography;
    expect([overline.fontSize, overline.fontWeight, overline.textTransform]).toEqual(["0.6875rem", 600, "uppercase"]);
  });

  it("retains the token-owned IconButton root style override", () => {
    const theme = createAppTheme("light");

    expect(theme.components?.MuiIconButton?.styleOverrides?.root).toEqual(
      expect.objectContaining({ borderRadius: expect.any(Number) }),
    );
  });
});
