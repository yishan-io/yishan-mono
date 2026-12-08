import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import type { AgentProviderInfo } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentProviderSettingsView } from "./AgentProviderSettingsView";

const mocked = {
  listProviders: vi.fn(),
  saveApiKey: vi.fn(),
  removeProvider: vi.fn(),
};

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.listProviders": async () => ({ providers: await mocked.listProviders() }),
    "agentSession.saveApiKey": (params) => mocked.saveApiKey(params),
    "agentSession.removeProvider": (params) => mocked.removeProvider(params),
    "agentSession.listEndpoints": async () => ({ endpoints: [] }),
  })),
);

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

const apiKeyProvider = { provider: "deepseek", configured: true, type: "api_key" };
const oauthProvider = { provider: "openai-codex", configured: true, type: "oauth" };
const ambientProvider = { provider: "amazon-bedrock", configured: true };
const unusedProvider = { provider: "anthropic", configured: false, oauth: true };

function mockListOnce(providers: AgentProviderInfo[]) {
  mocked.listProviders.mockResolvedValueOnce(providers);
}

/** The add button is disabled until the list has loaded. */
async function openAddDialog() {
  await screen.findByText("settings.providers.empty");
  fireEvent.click(screen.getByText("settings.providers.actions.add"));
}

describe("AgentProviderSettingsView", () => {
  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.clearAllMocks();
  });

  it("renders registered providers with name and credential-type badge", async () => {
    mockListOnce([apiKeyProvider, oauthProvider]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    expect(await screen.findByText("DeepSeek")).toBeTruthy();
    expect(screen.getByText("OpenAI Codex")).toBeTruthy();
    expect(screen.getByText("settings.providers.credentialType.apiKey")).toBeTruthy();
    expect(screen.getByText("settings.providers.credentialType.oauth")).toBeTruthy();
  });

  it("leaves custom endpoints to their own section", async () => {
    mockListOnce([apiKeyProvider, { provider: "acme-gw", configured: true, type: "api_key", custom: true }]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    expect(await screen.findByText("DeepSeek")).toBeTruthy();
    expect(screen.queryByText("acme-gw")).toBeNull();
  });

  it("renders environment providers with an Environment chip and no edit or remove", async () => {
    mockListOnce([ambientProvider]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    expect(await screen.findByText("Amazon Bedrock")).toBeTruthy();
    expect(screen.getByText("settings.providers.credentialType.ambient")).toBeTruthy();
    expect(screen.queryByLabelText(/settings.providers.actions.edit/)).toBeNull();
    expect(screen.queryByLabelText(/settings.providers.actions.remove/)).toBeNull();
  });

  it("shows edit button only for api_key entries", async () => {
    mockListOnce([apiKeyProvider, oauthProvider]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    await screen.findByText("DeepSeek");
    const editButtons = screen.getAllByLabelText(/settings.providers.actions.edit/);
    expect(editButtons).toHaveLength(1);
    const [editButton] = editButtons;
    expect(editButton?.getAttribute("aria-label")).toContain("DeepSeek");
    expect(screen.queryByLabelText("settings.providers.actions.edit OpenAI Codex")).toBeNull();
  });

  it("renders empty state when no providers are registered", async () => {
    mockListOnce([unusedProvider]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    expect(await screen.findByText("settings.providers.empty")).toBeTruthy();
  });

  it("shows load error and its reason when listing fails", async () => {
    mocked.listProviders.mockRejectedValueOnce(new Error("the Yishan agent is unavailable: key is missing"));

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    expect(
      await screen.findByText("settings.providers.loadError the Yishan agent is unavailable: key is missing"),
    ).toBeTruthy();
  });

  it("adds a provider through the dialog and refreshes", async () => {
    mockListOnce([]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    await openAddDialog();

    expect(await screen.findByText("settings.providers.dialog.addTitle")).toBeTruthy();

    fireEvent.mouseDown(screen.getByRole("combobox"));
    const option = await screen.findByRole("option", { name: "DeepSeek" });
    fireEvent.click(option);

    const keyInput = document.querySelector('input[type="password"]') as HTMLInputElement;
    fireEvent.change(keyInput, {
      target: { value: "sk-test-secret" },
    });

    fireEvent.click(screen.getByText("settings.providers.actions.save"));

    await waitFor(() => {
      expect(mocked.saveApiKey).toHaveBeenCalledWith({ provider: "deepseek", key: "sk-test-secret" });
    });
    await waitFor(() => expect(mocked.listProviders).toHaveBeenCalledTimes(2)); // initial load + refresh after save
  });

  it("edits an existing provider by re-entering the key", async () => {
    mockListOnce([apiKeyProvider]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    fireEvent.click(await screen.findByLabelText("settings.providers.actions.edit DeepSeek"));

    expect(await screen.findByText("settings.providers.dialog.editTitle")).toBeTruthy();
    // Provider select is read-only in edit mode.
    expect(screen.getByRole("combobox").getAttribute("aria-disabled")).toBe("true");

    const keyInput = document.querySelector('input[type="password"]') as HTMLInputElement;
    fireEvent.change(keyInput, {
      target: { value: "sk-new-key" },
    });
    fireEvent.click(screen.getByText("settings.providers.actions.save"));

    await waitFor(() => {
      expect(mocked.saveApiKey).toHaveBeenCalledWith({ provider: "deepseek", key: "sk-new-key" });
    });
  });

  it("removes a provider after confirmation", async () => {
    mockListOnce([apiKeyProvider]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    fireEvent.click(await screen.findByLabelText("settings.providers.actions.remove DeepSeek"));

    expect(await screen.findByText("settings.providers.removeDialog.title")).toBeTruthy();
    fireEvent.click(screen.getByText("settings.providers.removeDialog.confirm"));

    await waitFor(() => {
      expect(mocked.removeProvider).toHaveBeenCalledWith({ provider: "deepseek" });
    });
    await waitFor(() => expect(mocked.listProviders).toHaveBeenCalledTimes(2)); // initial load + refresh after remove
  });

  it("offers only a subscription sign-in for oauth-only providers", async () => {
    mockListOnce([]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    await openAddDialog();
    await screen.findByText("settings.providers.dialog.addTitle");

    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: /OpenAI Codex/ }));

    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getByText("settings.providers.dialog.oauthOnlyHint")).toBeTruthy();
    expect(screen.queryByText("settings.providers.actions.save")).toBeNull();
    expect(screen.getByText("settings.providers.dialog.signInWithSubscription")).toBeTruthy();
  });

  it("tags subscription-capable providers in the dropdown but not api-key-only or OAuth-gateway ones", async () => {
    mockListOnce([]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    await openAddDialog();
    await screen.findByText("settings.providers.dialog.addTitle");

    fireEvent.mouseDown(screen.getByRole("combobox"));

    const anthropicOption = await screen.findByRole("option", { name: /Anthropic/ });
    expect(anthropicOption.textContent).toContain("settings.providers.dialog.subscriptionTag");

    const deepseekOption = await screen.findByRole("option", { name: "DeepSeek" });
    expect(deepseekOption.textContent).not.toContain("settings.providers.dialog.subscriptionTag");

    // OpenRouter has OAuth sign-in but is NOT a subscription — no tag.
    const openrouterOption = await screen.findByRole("option", { name: /OpenRouter/ });
    expect(openrouterOption.textContent).not.toContain("settings.providers.dialog.subscriptionTag");
  });

  it("saves environment values together with the required API key", async () => {
    mockListOnce([]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    await openAddDialog();
    await screen.findByText("settings.providers.dialog.addTitle");

    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: /Cloudflare AI Gateway/ }));

    const save = screen.getByText("settings.providers.actions.save").closest("button") as HTMLButtonElement;
    const [envInput] = (await screen.findAllByRole("textbox")) as HTMLInputElement[]; // CLOUDFLARE_ACCOUNT_ID
    fireEvent.change(envInput as HTMLInputElement, { target: { value: "account-1" } });
    expect(save.disabled).toBe(true); // an API key is required

    const keyInput = document.querySelector('input[type="password"]') as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: "cf-key" } });
    fireEvent.click(save);

    await waitFor(() => {
      expect(mocked.saveApiKey).toHaveBeenCalledWith({
        provider: "cloudflare-ai-gateway",
        key: "cf-key",
        env: { CLOUDFLARE_ACCOUNT_ID: "account-1" },
      });
    });
  });

  it("offers both an API key and a subscription sign-in for both-mode providers", async () => {
    mockListOnce([]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    await openAddDialog();
    await screen.findByText("settings.providers.dialog.addTitle");

    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: /Anthropic/ }));

    expect(document.querySelector('input[type="password"]')).not.toBeNull();
    expect(screen.getByText("settings.providers.dialog.subscriptionHint")).toBeTruthy();
    expect(screen.getByText("settings.providers.dialog.signInWithSubscription")).toBeTruthy();
  });

  it("never renders saved API keys in the list", async () => {
    mockListOnce([apiKeyProvider]);

    renderWithQueryClient(<AgentProviderSettingsView />, rendererQueryClient);

    await screen.findByText("DeepSeek");
    expect(document.body.textContent).not.toContain("sk-");
  });
});
