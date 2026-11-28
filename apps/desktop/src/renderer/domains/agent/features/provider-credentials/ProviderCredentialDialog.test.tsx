// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderCredentialDialog } from "./ProviderCredentialDialog";

const mocked = vi.hoisted(() => ({ saveProviderApiKey: vi.fn() }));

vi.mock("../../commands/ysProviderCommands", () => ({
  saveProviderApiKey: mocked.saveProviderApiKey,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function renderDialog(providerId: string, onSaved = vi.fn()) {
  render(
    <ProviderCredentialDialog open mode="add" initialProviderId={providerId} onClose={vi.fn()} onSaved={onSaved} />,
  );
  return onSaved;
}

describe("ProviderCredentialDialog", () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("saves an API key and reports the provider", async () => {
    mocked.saveProviderApiKey.mockResolvedValueOnce(undefined);
    const onSaved = renderDialog("deepseek");
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "  sk-secret  " },
    });
    fireEvent.click(screen.getByText("settings.providers.actions.save"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("deepseek"));
    expect(mocked.saveProviderApiKey).toHaveBeenCalledWith("deepseek", "sk-secret", undefined);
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

  it("offers neither a key nor a sign-in for oauth-only providers", () => {
    renderDialog("openai-codex");
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getByText("settings.providers.dialog.oauthOnlyHint")).toBeTruthy();
    expect(screen.queryAllByRole("button").map((button) => button.textContent)).toEqual([
      "settings.providers.actions.cancel",
    ]);
  });
});
