// @vitest-environment jsdom

import { Dialog } from "@mui/material";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModelMenu } from "./ModelMenu";
import type { ModelPickerOption } from "./modelOptions";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const OPTIONS = [
  { id: "sonnet", name: "Sonnet", providerId: "anthropic", providerName: "Anthropic" },
] as ModelPickerOption[];

function renderMenuInDialog(onDialogClose: () => void, onMenuClose: () => void) {
  render(
    <Dialog open onClose={onDialogClose}>
      <input aria-label="trigger" />
      <ModelMenu
        anchorEl={document.body}
        open
        options={OPTIONS}
        selectedModelId={null}
        selectedProviderId="anthropic"
        onClose={onMenuClose}
        onProviderChange={vi.fn()}
        onModelSelect={vi.fn()}
      />
    </Dialog>,
  );
}

describe("ModelMenu", () => {
  afterEach(cleanup);

  it("closes on Escape with focus on its trigger, without closing the dialog", () => {
    const onDialogClose = vi.fn();
    const onMenuClose = vi.fn();
    renderMenuInDialog(onDialogClose, onMenuClose);

    fireEvent.keyDown(screen.getByRole("textbox", { name: "trigger" }), { key: "Escape" });

    expect(onMenuClose).toHaveBeenCalledTimes(1);
    expect(onDialogClose).not.toHaveBeenCalled();
  });

  it("closes on Escape pressed inside the menu without closing the dialog", () => {
    const onDialogClose = vi.fn();
    const onMenuClose = vi.fn();
    renderMenuInDialog(onDialogClose, onMenuClose);

    fireEvent.keyDown(screen.getByLabelText("common.modelPicker.searchAriaLabel", { selector: "input" }), {
      key: "Escape",
    });

    expect(onMenuClose).toHaveBeenCalledTimes(1);
    expect(onDialogClose).not.toHaveBeenCalled();
  });
});
