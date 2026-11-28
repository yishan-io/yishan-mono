// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentProviderSettingsView } from "./AgentProviderSettingsView";

const mocked = {
  listProviderCredentials: vi.fn(),
  saveProviderApiKey: vi.fn(),
  removeProviderCredential: vi.fn(),
};

vi.mock("../../commands/ysProviderCommands", () => ({
  get listProviderCredentials() {
    return mocked.listProviderCredentials;
  },
  get removeProviderCredential() {
    return mocked.removeProviderCredential;
  },
  get saveProviderApiKey() {
    return mocked.saveProviderApiKey;
  },
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

const apiKeyProvider = { provider: "deepseek", type: "api_key" };
const oauthProvider = { provider: "openai-codex", type: "oauth" };
const ambientProvider = { provider: "amazon-bedrock", type: "ambient" };

function mockListOnce(providers: Array<{ provider: string; type: string }>) {
  mocked.listProviderCredentials.mockResolvedValueOnce(providers);
}

describe("AgentProviderSettingsView", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders registered providers with name and credential-type badge", async () => {
    mockListOnce([apiKeyProvider, oauthProvider]);

    render(<AgentProviderSettingsView />);

    expect(await screen.findByText("DeepSeek")).toBeTruthy();
    expect(screen.getByText("OpenAI Codex")).toBeTruthy();
    expect(screen.getByText("settings.providers.credentialType.apiKey")).toBeTruthy();
    expect(screen.getByText("settings.providers.credentialType.oauth")).toBeTruthy();
  });

  it("renders environment providers with an Environment chip and no edit or remove", async () => {
    mockListOnce([ambientProvider]);

    render(<AgentProviderSettingsView />);

    expect(await screen.findByText("Amazon Bedrock")).toBeTruthy();
    expect(screen.getByText("settings.providers.credentialType.ambient")).toBeTruthy();
    expect(screen.queryByLabelText(/settings.providers.actions.edit/)).toBeNull();
    expect(screen.queryByLabelText(/settings.providers.actions.remove/)).toBeNull();
  });

  it("shows edit button only for api_key entries", async () => {
    mockListOnce([apiKeyProvider, oauthProvider]);

    render(<AgentProviderSettingsView />);

    await screen.findByText("DeepSeek");
    const editButtons = screen.getAllByLabelText(/settings.providers.actions.edit/);
    expect(editButtons).toHaveLength(1);
    const [editButton] = editButtons;
    expect(editButton?.getAttribute("aria-label")).toContain("DeepSeek");
    expect(screen.queryByLabelText("settings.providers.actions.edit OpenAI Codex")).toBeNull();
  });

  it("renders empty state when no providers are registered", async () => {
    mockListOnce([]);

    render(<AgentProviderSettingsView />);

    expect(await screen.findByText("settings.providers.empty")).toBeTruthy();
  });

  it("shows load error when listing fails", async () => {
    mocked.listProviderCredentials.mockRejectedValueOnce(new Error("boom"));

    render(<AgentProviderSettingsView />);

    expect(await screen.findByText("settings.providers.loadError")).toBeTruthy();
  });

  it("adds a provider through the dialog and refreshes", async () => {
    mockListOnce([]);

    render(<AgentProviderSettingsView />);

    fireEvent.click(await screen.findByText("settings.providers.actions.add"));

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
      expect(mocked.saveProviderApiKey).toHaveBeenCalledWith("deepseek", "sk-test-secret", undefined);
    });
    expect(mocked.listProviderCredentials).toHaveBeenCalledTimes(2); // initial load + refresh after save
  });

  it("edits an existing provider by re-entering the key", async () => {
    mockListOnce([apiKeyProvider]);

    render(<AgentProviderSettingsView />);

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
      expect(mocked.saveProviderApiKey).toHaveBeenCalledWith("deepseek", "sk-new-key", undefined);
    });
  });

  it("removes a provider after confirmation", async () => {
    mockListOnce([apiKeyProvider]);

    render(<AgentProviderSettingsView />);

    fireEvent.click(await screen.findByLabelText("settings.providers.actions.remove DeepSeek"));

    expect(await screen.findByText("settings.providers.removeDialog.title")).toBeTruthy();
    fireEvent.click(screen.getByText("settings.providers.removeDialog.confirm"));

    await waitFor(() => {
      expect(mocked.removeProviderCredential).toHaveBeenCalledWith("deepseek");
    });
    expect(mocked.listProviderCredentials).toHaveBeenCalledTimes(2); // initial load + refresh after remove
  });

  it("cannot add oauth-only providers yet: no key field, no sign-in, a hint", async () => {
    mockListOnce([]);

    render(<AgentProviderSettingsView />);

    fireEvent.click(await screen.findByText("settings.providers.actions.add"));
    await screen.findByText("settings.providers.dialog.addTitle");

    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: /OpenAI Codex/ }));

    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getByText("settings.providers.dialog.oauthOnlyHint")).toBeTruthy();
    expect(screen.queryByText("settings.providers.actions.save")).toBeNull();
    expect(screen.queryByText("settings.providers.dialog.signInWithSubscription")).toBeNull();
  });

  it("tags subscription-capable providers in the dropdown but not api-key-only or OAuth-gateway ones", async () => {
    mockListOnce([]);

    render(<AgentProviderSettingsView />);

    fireEvent.click(await screen.findByText("settings.providers.actions.add"));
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

    render(<AgentProviderSettingsView />);

    fireEvent.click(await screen.findByText("settings.providers.actions.add"));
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
      expect(mocked.saveProviderApiKey).toHaveBeenCalledWith("cloudflare-ai-gateway", "cf-key", {
        CLOUDFLARE_ACCOUNT_ID: "account-1",
      });
    });
  });

  it("offers an API key but no sign-in for providers that also have subscriptions", async () => {
    mockListOnce([]);

    render(<AgentProviderSettingsView />);

    fireEvent.click(await screen.findByText("settings.providers.actions.add"));
    await screen.findByText("settings.providers.dialog.addTitle");

    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: /Anthropic/ }));

    expect(document.querySelector('input[type="password"]')).not.toBeNull();
    expect(screen.getByText("settings.providers.dialog.subscriptionHint")).toBeTruthy();
    expect(screen.queryByText("settings.providers.dialog.signInWithSubscription")).toBeNull();
  });

  it("never renders saved API keys in the list", async () => {
    mockListOnce([apiKeyProvider]);

    render(<AgentProviderSettingsView />);

    await screen.findByText("DeepSeek");
    expect(document.body.textContent).not.toContain("sk-");
  });
});
