// @vitest-environment jsdom

import { cachedPreference, seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Status } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toolSetupPreference } from "../../queries/toolSetupPreference";
import { ToolSetupPanel } from "./ToolSetupPanel";

const mocked = vi.hoisted(() => ({ listStatuses: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => ({
    "cliTools.listStatuses": mocked.listStatuses,
    "preferences.set": async ({ value }) => ({ found: true, value }),
  }));
});

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key.replace("onboarding.toolSetup.", "") }),
}));

function status(toolId: string, fields: Partial<Status> = {}): Status {
  return { toolId, category: "integration", label: toolId, installed: true, statusDetail: "", ...fields };
}

const LOGGED_OUT = [status("git"), status("github", { authenticated: false }), status("claude", { installed: false })];
const READY = [status("git"), status("github", { authenticated: true, account: "octo" }), status("claude")];

function renderPanel(onDone = vi.fn()) {
  renderWithQueryClient(<ToolSetupPanel onDone={onDone} />, rendererQueryClient);
  return onDone;
}

describe("ToolSetupPanel", () => {
  beforeEach(() => {
    seedPreference(toolSetupPreference);
    mocked.listStatuses.mockResolvedValue(LOGGED_OUT);
  });

  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.resetAllMocks();
  });

  it("detects afresh on open and shows what is missing with its commands", async () => {
    renderPanel();

    const github = await screen.findByTestId("tool-check-github");
    await waitFor(() => expect(within(github).getByText("state.loggedOut")).toBeTruthy());
    expect(within(github).getByText("gh auth login")).toBeTruthy();
    expect(within(screen.getByTestId("tool-check-claude")).getByText("state.missing")).toBeTruthy();
    expect(mocked.listStatuses).toHaveBeenCalledWith({ refresh: true });
    expect(screen.getByRole("button", { name: "continue" }).hasAttribute("disabled")).toBe(true);
  });

  it("turns ready after a login when the window regains focus", async () => {
    renderPanel();
    await screen.findByText("gh auth login");
    mocked.listStatuses.mockResolvedValue(READY);

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    const github = screen.getByTestId("tool-check-github");
    await waitFor(() => expect(within(github).getByText("state.ready")).toBeTruthy(), { timeout: 2_000 });
    expect(within(github).queryByText("gh auth login")).toBeNull();
    expect(screen.getByRole("button", { name: "continue" }).hasAttribute("disabled")).toBe(false);
    expect(screen.queryByRole("button", { name: "skip" })).toBeNull();
  });

  it("saves the setup as seen when the user skips", async () => {
    const onDone = renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "skip" }));

    expect(onDone).toHaveBeenCalledOnce();
    await waitFor(() => expect(cachedPreference(toolSetupPreference)).toEqual({ dismissed: true }));
  });

  it("saves the setup as seen when the user continues", async () => {
    mocked.listStatuses.mockResolvedValue(READY);
    const onDone = renderPanel();
    const continueButton = await screen.findByRole("button", { name: "continue" });
    await waitFor(() => expect(continueButton.hasAttribute("disabled")).toBe(false));

    fireEvent.click(continueButton);

    expect(onDone).toHaveBeenCalledOnce();
    await waitFor(() => expect(cachedPreference(toolSetupPreference)).toEqual({ dismissed: true }));
  });
});
