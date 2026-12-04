// @vitest-environment jsdom

import type { AgentLoginEvent } from "@shared/contracts/agentLogin";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderCredentialDialog } from "./ProviderCredentialDialog";

const mocked = vi.hoisted(() => ({
  saveProviderApiKey: vi.fn(),
  refreshProviders: vi.fn(),
  openSignInPage: vi.fn(),
  onEvent: null as ((event: AgentLoginEvent) => void) | null,
  respond: vi.fn(),
  cancel: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock("../../mutations/providerMutations", () => ({
  saveProviderApiKey: mocked.saveProviderApiKey,
  refreshProviders: mocked.refreshProviders,
}));

vi.mock("../../runtime/providerSignIn", () => ({
  openSignInPage: mocked.openSignInPage,
  startProviderSignIn: async (_provider: string, onEvent: (event: AgentLoginEvent) => void) => {
    mocked.onEvent = onEvent;
    return { respond: mocked.respond, cancel: mocked.cancel, dispose: mocked.dispose };
  },
}));

const emit = (event: AgentLoginEvent) => act(() => mocked.onEvent?.(event));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function renderDialog(providerId: string, onSaved = vi.fn()) {
  render(<ProviderCredentialDialog mode="add" initialProviderId={providerId} onClose={vi.fn()} onSaved={onSaved} />);
  return onSaved;
}

describe("ProviderCredentialDialog", () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
    mocked.onEvent = null;
  });

  it("saves an API key and reports the provider", async () => {
    mocked.saveProviderApiKey.mockResolvedValueOnce(undefined);
    const onSaved = renderDialog("deepseek");
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "  sk-secret  " },
    });
    fireEvent.click(screen.getByText("settings.providers.actions.save"));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mocked.saveProviderApiKey).toHaveBeenCalledWith({ provider: "deepseek", key: "sk-secret" });
  });

  it("shows a save failure and stays open for a retry", async () => {
    mocked.saveProviderApiKey.mockRejectedValueOnce(new Error("bad key"));
    const onSaved = renderDialog("deepseek");
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "sk-x" },
    });
    fireEvent.click(screen.getByText("settings.providers.actions.save"));
    expect((await screen.findByRole("alert")).textContent).toBe("bad key");
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByText("settings.providers.actions.save").closest("button")?.disabled).toBe(false);
  });

  it("signs in with a subscription: method, browser, pasted code, done", async () => {
    mocked.openSignInPage.mockResolvedValue(undefined);
    mocked.respond.mockResolvedValue(undefined);
    const onSaved = renderDialog("openai-codex");
    expect(document.querySelector('input[type="password"]')).toBeNull();
    fireEvent.click(screen.getByText("settings.providers.dialog.signInWithSubscription"));
    await waitFor(() => expect(mocked.onEvent).not.toBeNull());

    emit({
      type: "prompt",
      promptId: "p1",
      kind: "select",
      message: "Method?",
      options: [
        { id: "browser", label: "Browser" },
        { id: "device_code", label: "Device code" },
      ],
    });
    fireEvent.click(screen.getByText("Browser"));
    expect(mocked.respond).toHaveBeenCalledWith("p1", "browser");

    emit({ type: "auth_url", url: "https://auth.example.test/authorize" });
    expect(mocked.openSignInPage).toHaveBeenCalledWith("https://auth.example.test/authorize");
    emit({
      type: "prompt",
      promptId: "p2",
      kind: "manual_code",
      message: "Paste",
      placeholder: "http://localhost:1455/auth/callback",
    });
    fireEvent.change(screen.getByPlaceholderText("http://localhost:1455/auth/callback"), {
      target: { value: " http://localhost:1455/auth/callback?code=x " },
    });
    fireEvent.click(screen.getByText("settings.providers.signIn.submit"));
    expect(mocked.respond).toHaveBeenCalledWith("p2", "http://localhost:1455/auth/callback?code=x");

    emit({ type: "done" });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mocked.refreshProviders).toHaveBeenCalled();
    expect(mocked.dispose).toHaveBeenCalled();
  });

  it("cancels a running sign-in and shows the device code", async () => {
    mocked.cancel.mockResolvedValue(undefined);
    const onSaved = renderDialog("openai-codex");
    fireEvent.click(screen.getByText("settings.providers.dialog.signInWithSubscription"));
    await waitFor(() => expect(mocked.onEvent).not.toBeNull());
    emit({ type: "device_code", userCode: "AB-12", verificationUri: "https://auth.example.test/device" });
    expect(screen.getByText("AB-12")).toBeTruthy();
    fireEvent.click(screen.getByText("settings.providers.actions.cancel"));
    expect(mocked.cancel).toHaveBeenCalled();
    emit({ type: "failed", reason: "cancelled" });
    expect(screen.getByText(/settings.providers.signIn.failed.cancelled/)).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("cancels a running sign-in when the dialog goes away", async () => {
    mocked.cancel.mockResolvedValue(undefined);
    renderDialog("openai-codex");
    fireEvent.click(screen.getByText("settings.providers.dialog.signInWithSubscription"));
    await waitFor(() => expect(mocked.onEvent).not.toBeNull());
    await act(async () => {});
    cleanup();
    expect(mocked.cancel).toHaveBeenCalledTimes(1);
    expect(mocked.dispose).toHaveBeenCalledTimes(1);
  });
});
