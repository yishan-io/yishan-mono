// @vitest-environment jsdom

import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { markdownPreference } from "../../queries/markdownPreference";
import { MarkdownPreview } from "./MarkdownPreview";

const parseMock = vi.fn<(content: string) => Promise<string>>();

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.set": async ({ value }) => ({ found: true, value }) });
});
vi.mock("./markdownParser", () => ({ parseMarkdownToHtml: (content: string) => parseMock(content) }));

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});

describe("MarkdownPreview outline", () => {
  const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

  beforeEach(() => {
    seedPreference(markdownPreference, { isOutlineVisible: true });
    parseMock.mockResolvedValue(`
      <h1>Intro</h1>
      <p>Start</p>
      <h2>Setup</h2>
      <h3>Install</h3>
      <h2>Usage</h2>
    `);
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    seedPreference(markdownPreference);
    HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    parseMock.mockReset();
  });

  it("stays hidden by default when outline visibility setting is off", async () => {
    seedPreference(markdownPreference);

    renderWithAppTheme(<MarkdownPreview content="# placeholder" />);

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Intro" })).toBeNull();
    });

    expect(await screen.findByRole("button", { name: "Show outline" })).toBeTruthy();
  });

  it("renders an outline from nested headings", async () => {
    renderWithAppTheme(<MarkdownPreview content="# placeholder" />);

    expect(await screen.findByRole("button", { name: "Intro" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Setup" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Install" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Usage" })).toBeTruthy();
  });

  it("scrolls the matching heading into view when an outline item is clicked", async () => {
    renderWithAppTheme(<MarkdownPreview content="# placeholder" />);

    fireEvent.click(await screen.findByRole("button", { name: "Usage" }));

    await waitFor(() => {
      expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    });
  });

  it("collapses and re-expands nested headings", async () => {
    renderWithAppTheme(<MarkdownPreview content="# placeholder" />);

    fireEvent.click(await screen.findByRole("button", { name: "Collapse Setup" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: "Expand Setup" }));

    expect(await screen.findByRole("button", { name: "Install" })).toBeTruthy();
  });

  it("hides and shows the outline panel", async () => {
    renderWithAppTheme(<MarkdownPreview content="# placeholder" />);

    expect(await screen.findByRole("button", { name: "Hide outline" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Hide outline" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Intro" })).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: "Show outline" }));

    expect(await screen.findByRole("button", { name: "Intro" })).toBeTruthy();
  });
});
