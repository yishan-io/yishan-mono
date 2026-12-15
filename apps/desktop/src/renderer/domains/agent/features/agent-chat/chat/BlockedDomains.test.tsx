import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { SandboxDomain } from "@yishan-io/core/daemon/generated";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatBlockedEntries } from "./ChatBlockedEntries";

const mocked = vi.hoisted(() => ({
  stored: { value: undefined as unknown },
  domains: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values?: { domain?: string }) => (values?.domain ? `${key} ${values.domain}` : key),
  }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "preferences.get": async () => ({ found: true, value: mocked.stored.value }),
    "preferences.set": async ({ value }) => {
      mocked.stored.value = value;
      return { found: true, value };
    },
    "sandbox.listDomains": async (params) => ({ domains: mocked.domains(params) }),
    "sandbox.dismissDomain": async (params) => mocked.dismiss(params),
    "sandbox.listWrites": async () => ({ writes: [] }),
  })),
);

const K = "agentChat.blocked";

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{`${pathname}${search}`}</output>;
}

function renderEntries() {
  return renderWithQueryClient(
    <MemoryRouter>
      <ChatBlockedEntries sessionId="s" />
      <Location />
    </MemoryRouter>,
  );
}

const REFUSED: SandboxDomain = {
  ownerKind: "chat",
  sessionId: "s",
  workspaceId: "w",
  projectId: "p",
  title: "",
  domain: "example.com",
  blocked: true,
  dismissed: false,
  count: 1,
  lastAt: new Date().toISOString(),
};

describe("BlockedDomains", () => {
  beforeEach(() => {
    mocked.stored.value = { network: { mode: "enforce", domains: ["*.allowed.com"] } };
  });

  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.clearAllMocks();
  });

  it("shows only what is refused and neither dismissed nor allowed since", async () => {
    mocked.domains.mockReturnValue([
      REFUSED,
      { ...REFUSED, domain: "reached.com", blocked: false },
      { ...REFUSED, domain: "dismissed.com", dismissed: true },
      { ...REFUSED, domain: "api.allowed.com" },
    ]);
    renderEntries();

    expect(await screen.findByText(`${K}.domain example.com`)).toBeTruthy();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(mocked.domains).toHaveBeenCalledWith({ sessionId: "s" });
  });

  it("allows the domain for the chat's project, after which the entry goes", async () => {
    mocked.domains.mockReturnValue([REFUSED]);
    renderEntries();
    fireEvent.click(await screen.findByRole("button", { name: `${K}.allowInProject` }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(mocked.stored.value).toMatchObject({
      network: { domains: ["*.allowed.com"] },
      projects: { p: { network: { domains: ["example.com"] } } },
    });
  });

  it("dismisses an entry without allowing the domain", async () => {
    mocked.domains.mockReturnValueOnce([REFUSED]).mockReturnValue([{ ...REFUSED, dismissed: true }]);
    renderEntries();
    fireEvent.click(await screen.findByRole("button", { name: `${K}.dismiss` }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(mocked.dismiss).toHaveBeenCalledWith({ sessionId: "s", domain: "example.com" });
    expect(mocked.stored.value).toEqual({ network: { mode: "enforce", domains: ["*.allowed.com"] } });
  });
});
