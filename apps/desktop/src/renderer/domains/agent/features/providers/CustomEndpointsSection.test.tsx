import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import type { AgentEndpoint } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomEndpointsSection } from "./CustomEndpointsSection";

const mocked = {
  listEndpoints: vi.fn(),
  saveEndpoint: vi.fn(),
  removeEndpoint: vi.fn(),
  discover: vi.fn(),
};

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.listEndpoints": async () => ({ endpoints: await mocked.listEndpoints() }),
    "agentSession.saveEndpoint": (params) => mocked.saveEndpoint(params),
    "agentSession.removeEndpoint": (params) => mocked.removeEndpoint(params),
    "agentSession.discoverEndpointModels": async (params) => ({ models: await mocked.discover(params) }),
    "agentSession.listProviders": async () => ({ providers: [] }),
  })),
);

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));

const acme: AgentEndpoint = {
  id: "acme-gw",
  name: "Acme GW",
  baseUrl: "http://localhost:4000/v1",
  api: "openai-completions",
  headers: { "X-Team": "core" },
  models: [{ id: "team/gpt-x", contextWindow: 200000 }],
  hasKey: true,
};

function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("CustomEndpointsSection", () => {
  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.clearAllMocks();
  });

  it("lists endpoints with their address and models", async () => {
    mocked.listEndpoints.mockResolvedValue([acme]);

    renderWithQueryClient(<CustomEndpointsSection />, rendererQueryClient);

    expect(await screen.findByText("Acme GW")).toBeTruthy();
    expect(screen.getByText("http://localhost:4000/v1")).toBeTruthy();
  });

  it("adds an endpoint with models fetched from it", async () => {
    mocked.listEndpoints.mockResolvedValue([]);
    mocked.discover.mockResolvedValue([{ id: "llama-3" }]);
    mocked.saveEndpoint.mockResolvedValue({ ...acme, id: "local" });
    renderWithQueryClient(<CustomEndpointsSection />, rendererQueryClient);
    await screen.findByText("settings.providers.endpoints.empty");

    fireEvent.click(screen.getByText("settings.providers.endpoints.actions.add"));
    typeInto("settings.providers.endpoints.dialog.nameLabel", "Local");
    typeInto("settings.providers.endpoints.dialog.baseUrlLabel", "http://localhost:4000/v1");
    typeInto("settings.providers.endpoints.dialog.keyLabel", "sk-local");
    fireEvent.click(screen.getByText("settings.providers.endpoints.dialog.fetchModels"));
    await waitFor(() => expect(screen.getByDisplayValue("llama-3")).toBeTruthy());
    expect(mocked.discover).toHaveBeenCalledWith({
      baseUrl: "http://localhost:4000/v1",
      api: "openai-completions",
      apiKey: "sk-local",
      headers: {},
    });
    fireEvent.click(screen.getByText("settings.providers.actions.save"));

    await waitFor(() =>
      expect(mocked.saveEndpoint).toHaveBeenCalledWith({
        endpoint: {
          name: "Local",
          baseUrl: "http://localhost:4000/v1",
          api: "openai-completions",
          models: [{ id: "llama-3" }],
        },
        apiKey: "sk-local",
      }),
    );
  });

  it("edits an endpoint without resending its key", async () => {
    mocked.listEndpoints.mockResolvedValue([acme]);
    mocked.saveEndpoint.mockResolvedValue(acme);
    renderWithQueryClient(<CustomEndpointsSection />, rendererQueryClient);

    fireEvent.click(await screen.findByText("settings.providers.endpoints.actions.edit"));
    typeInto("settings.providers.endpoints.dialog.nameLabel", "Acme Gateway");
    fireEvent.click(screen.getByText("settings.providers.actions.save"));

    await waitFor(() => expect(mocked.saveEndpoint).toHaveBeenCalledTimes(1));
    const [params] = mocked.saveEndpoint.mock.calls[0] ?? [];
    expect(params).toEqual({
      endpoint: {
        id: "acme-gw",
        name: "Acme Gateway",
        baseUrl: "http://localhost:4000/v1",
        api: "openai-completions",
        headers: { "X-Team": "core" },
        models: [{ id: "team/gpt-x", contextWindow: 200000 }],
      },
    });
  });

  it("refuses to save without a model", async () => {
    mocked.listEndpoints.mockResolvedValue([]);
    renderWithQueryClient(<CustomEndpointsSection />, rendererQueryClient);
    await screen.findByText("settings.providers.endpoints.empty");

    fireEvent.click(screen.getByText("settings.providers.endpoints.actions.add"));
    typeInto("settings.providers.endpoints.dialog.nameLabel", "Local");
    typeInto("settings.providers.endpoints.dialog.baseUrlLabel", "http://localhost:4000/v1");
    fireEvent.click(screen.getByText("settings.providers.actions.save"));

    expect(await screen.findByText("settings.providers.endpoints.errors.modelsRequired")).toBeTruthy();
    expect(mocked.saveEndpoint).not.toHaveBeenCalled();
  });
});
