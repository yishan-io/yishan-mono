// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";
import { FormDialog } from "./FormDialog";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(cleanup);

describe("FormDialog", () => {
  it("draws a destructive confirmation as a red text button and others as a filled one", () => {
    render(
      <>
        <ConfirmDialog
          open
          title="Remove"
          description="Sure?"
          confirmLabel="Remove"
          confirmColor="error"
          onCancel={vi.fn()}
          onConfirm={vi.fn()}
        />
        <FormDialog open title="Save" submitLabel="Save" onSubmit={vi.fn()} onClose={vi.fn()}>
          Content
        </FormDialog>
      </>,
    );

    const [remove, save] = screen.getAllByTestId("dialog-submit");
    expect(remove?.classList).toContain("MuiButton-text");
    expect(remove?.classList).toContain("MuiButton-colorError");
    expect(save?.classList).toContain("MuiButton-contained");
  });

  it("puts cancel first and the other actions before submit", () => {
    render(
      <FormDialog
        open
        title="Edit"
        submitLabel="Save"
        secondaryAction={<button type="button">Delete</button>}
        extraActions={<button type="button">Sign in</button>}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      >
        Content
      </FormDialog>,
    );

    const labels = screen.getAllByRole("button").map((button) => button.textContent);
    expect(labels).toEqual(["common.actions.cancel", "Delete", "Sign in", "Save"]);
  });

  it("does not submit or close while busy", () => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    render(
      <FormDialog open busy title="Title" submitLabel="Save" onSubmit={onSubmit} onClose={onClose}>
        Content
      </FormDialog>,
    );

    fireEvent.submit(screen.getByRole("dialog"));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not submit until it can", () => {
    const onSubmit = vi.fn();
    render(
      <FormDialog open canSubmit={false} title="Title" submitLabel="Save" onSubmit={onSubmit} onClose={vi.fn()}>
        Content
      </FormDialog>,
    );

    fireEvent.submit(screen.getByRole("dialog"));

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not submit the form a nested dialog was opened from", () => {
    const onSubmit = vi.fn();
    const onConfirm = vi.fn();
    render(
      <FormDialog open title="Edit" submitLabel="Save" onSubmit={onSubmit} onClose={vi.fn()}>
        <ConfirmDialog
          open
          title="Delete"
          description="Sure?"
          confirmLabel="Delete it"
          onCancel={vi.fn()}
          onConfirm={onConfirm}
        />
      </FormDialog>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
