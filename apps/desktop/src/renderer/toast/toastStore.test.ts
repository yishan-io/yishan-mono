import { beforeEach, describe, expect, it } from "vitest";
import { showToast, toastStore } from "./toastStore";

const messages = () => toastStore.getState().queue.map((toast) => toast.message);

beforeEach(() => {
  toastStore.setState({ queue: [] });
});

describe("toastStore", () => {
  it("queues toasts in order and dismisses one by id", () => {
    showToast({ severity: "success", message: "first" });
    showToast({ severity: "error", message: "second" });
    expect(messages()).toEqual(["first", "second"]);

    toastStore.getState().dismiss(toastStore.getState().queue[0]?.id ?? "");
    expect(messages()).toEqual(["second"]);
  });

  it("does not repeat a queued toast, but shows it again once dismissed", () => {
    showToast({ severity: "error", message: "same" });
    showToast({ severity: "error", message: "same" });
    expect(messages()).toEqual(["same"]);

    toastStore.setState({ queue: [] });
    showToast({ severity: "error", message: "same" });
    expect(messages()).toEqual(["same"]);
  });

  it("keeps toasts with the same message but another title or severity", () => {
    showToast({ severity: "error", title: "A", message: "same" });
    showToast({ severity: "error", title: "B", message: "same" });
    showToast({ severity: "warning", title: "B", message: "same" });
    expect(messages()).toHaveLength(3);
  });
});
