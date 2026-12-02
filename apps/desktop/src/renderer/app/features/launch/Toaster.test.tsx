// @vitest-environment jsdom

import { showToast, toastStore } from "@renderer/toast/toastStore";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "./Toaster";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  toastStore.setState({ queue: [] });
});

describe("Toaster", () => {
  it("shows the next toast when the first is closed", () => {
    render(<Toaster />);
    act(() => {
      showToast({ severity: "error", title: "Failed", message: "first" });
      showToast({ severity: "success", message: "second" });
    });
    expect(screen.getByRole("alert").textContent).toContain("Failedfirst");

    fireEvent.click(screen.getByRole("button", { name: "common.actions.close" }));
    expect(screen.getByRole("alert").textContent).toContain("second");
  });

  it("hides a success before an error", () => {
    vi.useFakeTimers();
    render(<Toaster />);
    act(() => showToast({ severity: "success", message: "done" }));
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.queryByText("done")).toBeNull();

    act(() => showToast({ severity: "error", message: "broken" }));
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getByText("broken")).toBeTruthy();
    act(() => vi.advanceTimersByTime(8_000));
    expect(screen.queryByText("broken")).toBeNull();
  });

  it("runs the action and closes the toast", () => {
    const onClick = vi.fn();
    showToast({ severity: "warning", message: "careful", action: { label: "Details", onClick } });
    render(<Toaster />);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.queryByText("careful")).toBeNull();
  });
});
