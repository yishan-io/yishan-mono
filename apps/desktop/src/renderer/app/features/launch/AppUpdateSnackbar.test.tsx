// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppUpdateSnackbar } from "./AppUpdateSnackbar";

const getPendingUpdate = vi.hoisted(() => vi.fn());
const dismissUpdate = vi.hoisted(() => vi.fn().mockResolvedValue({ ok: true }));

vi.mock("@renderer/transport/host/hostBridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/hostBridge")>()),
  getDesktopHostBridge: () => ({
    updates: {
      getPending: getPendingUpdate,
      dismiss: dismissUpdate,
      download: vi.fn(),
      install: vi.fn(),
    },
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/transport/host/hostEvents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/hostEvents")>()),
  subscribeHostEvent: vi.fn(() => () => undefined),
}));

describe("AppUpdateSnackbar", () => {
  beforeEach(() => {
    getPendingUpdate.mockReset();
    dismissUpdate.mockClear();
  });

  it("dismisses auto update availability through the host bridge", async () => {
    getPendingUpdate.mockResolvedValue({ status: "available", source: "auto", version: "1.2.3" });

    render(<AppUpdateSnackbar />);

    fireEvent.click(await screen.findByLabelText("app.update.closeAria"));

    await waitFor(() => {
      expect(dismissUpdate).toHaveBeenCalledTimes(1);
    });
  });

  it("does not dismiss manual update availability through the host bridge", async () => {
    getPendingUpdate.mockResolvedValue({ status: "available", source: "manual", version: "1.2.3" });

    render(<AppUpdateSnackbar />);

    fireEvent.click(await screen.findByLabelText("app.update.closeAria"));

    expect(dismissUpdate).not.toHaveBeenCalled();
  });
});
