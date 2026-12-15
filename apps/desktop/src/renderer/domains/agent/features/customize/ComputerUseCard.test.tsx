import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ComputerUseStatus } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ComputerUseCard } from "./ComputerUseCard";

const mocked = {
  status: vi.fn(),
  setEnabled: vi.fn(),
  uninstall: vi.fn(),
  openPermissions: vi.fn(),
};

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "computerUse.status": () => mocked.status(),
    "computerUse.setEnabled": (params) => mocked.setEnabled(params),
    "computerUse.uninstall": () => mocked.uninstall(),
    "computerUse.openPermissions": () => mocked.openPermissions(),
  })),
);

const K = "settings.customize.computerUse";

const OFF: ComputerUseStatus = { supported: true, enabled: false, version: "1.1.6", installed: false };
const ON: ComputerUseStatus = {
  ...OFF,
  enabled: true,
  installed: true,
  binaryPath: "/home/.yishan/tools/open-computer-use/1.1.6/OpenComputerUse",
  permissions: { accessibility: "granted", screenRecording: "denied" },
};

describe("ComputerUseCard", () => {
  beforeEach(() => {
    mocked.status.mockResolvedValue(OFF);
    mocked.setEnabled.mockResolvedValue(ON);
    mocked.uninstall.mockResolvedValue(OFF);
    mocked.openPermissions.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("turns computer use on, which installs open-computer-use", async () => {
    renderWithQueryClient(<ComputerUseCard />);
    expect((await screen.findByTestId("computer-use-install-state")).textContent).toBe(`${K}.install.notInstalled`);

    mocked.status.mockResolvedValue(ON);
    fireEvent.click(screen.getByRole("switch", { name: `${K}.title` }));

    await waitFor(() => expect(mocked.setEnabled).toHaveBeenCalledWith({ enabled: true }));
    await waitFor(() =>
      expect(screen.getByTestId("computer-use-install-state").textContent).toBe(`${K}.install.installed`),
    );
  });

  it("shows why turning it on failed and stays off", async () => {
    mocked.setEnabled.mockRejectedValue(new Error("checksum mismatch for the release"));
    renderWithQueryClient(<ComputerUseCard />);
    fireEvent.click(await screen.findByRole("switch", { name: `${K}.title` }));

    expect((await screen.findByTestId("computer-use-error")).textContent).toContain("checksum mismatch");
    await waitFor(() =>
      expect((screen.getByRole("switch", { name: `${K}.title` }) as HTMLInputElement).checked).toBe(false),
    );
  });

  it("shows open-computer-use's grants and opens its permission setup", async () => {
    mocked.status.mockResolvedValue(ON);
    renderWithQueryClient(<ComputerUseCard />);

    expect(await screen.findByTestId("computer-use-permission-granted")).toBeTruthy();
    expect(screen.getByTestId("computer-use-permission-missing")).toBeTruthy();
    fireEvent.click(screen.getByText(`${K}.actions.openPermissions`));

    await waitFor(() => expect(mocked.openPermissions).toHaveBeenCalled());
  });

  it("offers no permission setup once both grants are there, since it would have nothing to ask", async () => {
    mocked.status.mockResolvedValue({ ...ON, permissions: { accessibility: "granted", screenRecording: "granted" } });
    renderWithQueryClient(<ComputerUseCard />);

    expect(await screen.findAllByTestId("computer-use-permission-granted")).toHaveLength(2);
    expect(screen.queryByText(`${K}.actions.openPermissions`)).toBeNull();
  });

  it("uninstalls after confirmation", async () => {
    mocked.status.mockResolvedValue(ON);
    renderWithQueryClient(<ComputerUseCard />);
    fireEvent.click(await screen.findByText(`${K}.actions.uninstall`));
    fireEvent.click(screen.getByText(`${K}.uninstallDialog.confirm`));

    await waitFor(() => expect(mocked.uninstall).toHaveBeenCalled());
  });

  it("cannot be turned on where open-computer-use has no build", async () => {
    mocked.status.mockResolvedValue({ ...OFF, supported: false });
    renderWithQueryClient(<ComputerUseCard />);

    expect(((await screen.findByRole("switch", { name: `${K}.title` })) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId("computer-use-install-state").textContent).toBe(`${K}.install.unsupported`);
  });
});
