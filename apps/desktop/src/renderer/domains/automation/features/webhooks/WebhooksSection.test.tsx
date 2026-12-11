// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Webhook } from "@yishan-io/core/daemon/generated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeAutomation } from "../../testing/automationFixtures.testUtils";
import { WebhooksSection } from "./WebhooksSection";

const mocked = vi.hoisted(() => ({
  copy: vi.fn(async () => undefined),
  list: vi.fn(),
  create: vi.fn(),
  revoke: vi.fn(),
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
    "webhook.list": mocked.list,
    "webhook.create": mocked.create,
    "webhook.revoke": mocked.revoke,
    "automation.list": mocked.automations,
  });
});

vi.mock("@renderer/platform/clipboard", () => ({ copyToClipboard: mocked.copy }));

const ci: Webhook = {
  id: "hook-1",
  label: "CI",
  url: "https://relay.test/h/u/n/hook-1",
  createdAt: "2026-12-01T00:00:00.000Z",
};

function renderSection(canCreate = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <WebhooksSection canCreate={canCreate} />
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("WebhooksSection", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("creates a webhook and shows its secret once, keeping it nowhere after the dialog closes", async () => {
    mocked.list.mockResolvedValue([]);
    mocked.create.mockResolvedValue({ webhook: ci, secret: "test-secret" });
    const queryClient = renderSection();

    await screen.findByText("settings.eventSources.webhooks.empty");
    fireEvent.click(screen.getByRole("button", { name: "settings.eventSources.webhooks.add" }));
    fireEvent.change(screen.getByLabelText("settings.eventSources.create.label"), { target: { value: " CI " } });
    fireEvent.click(screen.getByRole("button", { name: "settings.eventSources.create.submit" }));

    expect(await screen.findByText("test-secret")).toBeTruthy();
    expect(mocked.create).toHaveBeenCalledWith({ label: "CI" });

    fireEvent.click(screen.getByRole("button", { name: "settings.eventSources.details.saved" }));
    await waitFor(() => expect(screen.queryByText("test-secret")).toBeNull());
    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toHaveLength(0));

    // The webhook is listed, and its details show the URL without the secret.
    fireEvent.click(await screen.findByRole("button", { name: "settings.eventSources.webhooks.howToSend" }));
    expect(screen.getByRole("dialog").textContent).toContain(ci.url);
    expect(screen.queryByText("settings.eventSources.details.secret")).toBeNull();
  });

  it("names the automations a webhook starts before it is revoked", async () => {
    mocked.list.mockResolvedValue([ci]);
    mocked.revoke.mockResolvedValue({ ok: true });
    const trigger = { source: "webhook", type: "webhook.received", filters: { hookIds: ["hook-1"] } };
    mocked.automations.mockResolvedValue([
      makeAutomation({ name: "Check the build", trigger }),
      makeAutomation({ id: "a-2" }),
    ]);
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "common.actions.more" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "settings.eventSources.revoke.confirm" }));
    expect(await screen.findByText("settings.eventSources.revoke.usedBy:Check the build")).toBeTruthy();
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await waitFor(() => expect(mocked.revoke).toHaveBeenCalledWith({ webhookId: "hook-1" }));
    expect(await screen.findByText("settings.eventSources.webhooks.empty")).toBeTruthy();
  });

  it("copies a webhook's URL from its details", async () => {
    mocked.list.mockResolvedValue([ci]);
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "settings.eventSources.webhooks.howToSend" }));
    // The URL is the first of the values to copy.
    fireEvent.click(screen.getAllByRole("button", { name: "settings.eventSources.copy" })[0] as HTMLElement);
    expect(mocked.copy).toHaveBeenCalledWith(ci.url);
    expect(await screen.findByRole("button", { name: "settings.eventSources.copied" })).toBeTruthy();
  });

  it("offers no new webhook while one cannot be created", async () => {
    mocked.list.mockResolvedValue([ci]);
    renderSection(false);
    await screen.findByText("CI");
    expect(screen.getByRole("button", { name: "settings.eventSources.webhooks.add" }).hasAttribute("disabled")).toBe(
      true,
    );
  });
});
