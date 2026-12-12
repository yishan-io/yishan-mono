// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GitHubHookRepo } from "@yishan-io/core/daemon/generated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeAutomation } from "../../testing/automationFixtures.testUtils";
import { GitHubSection } from "./GitHubSection";

const mocked = vi.hoisted(() => ({
  list: vi.fn(),
  install: vi.fn(),
  remove: vi.fn(),
  setSenders: vi.fn(async (params: { logins: string[] }) => params),
  automations: vi.fn(async () => [] as unknown[]),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, options?: { names?: string }) => (options?.names ? `${key}:${options.names}` : key),
  }),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "githubHook.list": mocked.list,
    "githubHook.install": mocked.install,
    "githubHook.remove": mocked.remove,
    "githubHook.getSenders": () => ({ logins: ["octo"] }),
    "githubHook.setSenders": mocked.setSenders,
    "automation.list": mocked.automations,
  });
});

const app = (overrides: Partial<GitHubHookRepo> = {}): GitHubHookRepo => ({
  repo: "octo/app",
  projectIds: ["project-1"],
  state: "off",
  error: "",
  ...overrides,
});

function renderSection(canInstall = true) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <GitHubSection canInstall={canInstall} />
    </QueryClientProvider>,
  );
}

const STATE = "settings.eventSources.github.state";
const findSwitch = () => screen.findByRole<HTMLInputElement>("switch", { name: "octo/app" });

describe("GitHubSection", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("adds the webhook of a repository that is turned on, and removes it when it is turned off", async () => {
    mocked.list.mockResolvedValueOnce([app()]).mockResolvedValueOnce([app({ state: "active" })]);
    mocked.list.mockResolvedValue([app()]);
    renderSection();

    fireEvent.click(await findSwitch());
    await screen.findByText(`${STATE}.active`);
    expect(mocked.install.mock.calls[0]?.[0]).toEqual({ repo: "octo/app" });

    await waitFor(async () => expect((await findSwitch()).disabled).toBe(false));
    fireEvent.click(await findSwitch());
    await waitFor(() => expect(screen.queryByText(`${STATE}.active`)).toBeNull());
    expect(mocked.remove.mock.calls[0]?.[0]).toEqual({ repo: "octo/app" });
  });

  it("says why a webhook could not be added, and leaves the repository off", async () => {
    mocked.list.mockResolvedValue([app({ state: "no_admin", error: "You need admin rights" })]);
    renderSection();
    expect((await findSwitch()).checked).toBe(false);
    expect(screen.getByText(`${STATE}.noAdmin`)).toBeTruthy();
    expect(screen.getByText("You need admin rights")).toBeTruthy();
  });

  it("offers to set up a failing webhook again, and names the automations it starts", async () => {
    mocked.list.mockResolvedValue([app({ state: "failing", error: "410 Gone" })]);
    mocked.automations.mockResolvedValue([
      makeAutomation({ name: "Fix CI", trigger: { source: "github", type: "github.ci.failed", filters: {} } }),
      makeAutomation({ id: "a-2", name: "Digest" }),
    ]);
    renderSection();
    expect(await screen.findByText("settings.eventSources.github.starts:Fix CI")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "settings.eventSources.github.installAgain" }));
    await waitFor(() => expect(mocked.install).toHaveBeenCalled());
  });

  it("cannot turn on a repository without the relay, but can turn one off", async () => {
    mocked.list.mockResolvedValue([app(), app({ repo: "octo/lib", state: "active" })]);
    renderSection(false);
    expect((await findSwitch()).disabled).toBe(true);
    expect(screen.getByRole<HTMLInputElement>("switch", { name: "octo/lib" }).disabled).toBe(false);
  });

  it("saves an added user, and keeps the last one", async () => {
    mocked.list.mockResolvedValue([app()]);
    renderSection();
    const field = await screen.findByLabelText<HTMLInputElement>("settings.eventSources.github.senders.label");
    await screen.findByText("octo");
    expect(screen.queryByTestId("CancelIcon")).toBeNull();
    expect(screen.queryByTitle("Clear")).toBeNull();
    fireEvent.keyDown(field, { key: "Backspace" });
    expect(mocked.setSenders).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "hubot" } });
    fireEvent.blur(field);
    await waitFor(() => expect(mocked.setSenders.mock.calls[0]?.[0]).toEqual({ logins: ["octo", "hubot"] }));
  });
});
