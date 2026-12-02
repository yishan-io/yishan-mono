// @vitest-environment jsdom

import type { BrowserHistoryGroup } from "@shared/contracts/desktopBridge/browser";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddressField } from "./AddressField";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const entry = (url: string, title: string) => ({ url, title, visitedAt: "2026-01-01T00:00:00.000Z" });
const historyGroups: BrowserHistoryGroup[] = [
  { host: "a.test", entries: [entry("https://a.test/1", "First"), entry("https://a.test/2", "Second")] },
  { host: "b.test", entries: [entry("https://b.test/", "Third")] },
];

function renderField(url = "") {
  const onNavigate = vi.fn();
  const props = { pageTitle: "Page", historyGroups, onNavigate };
  const { rerender } = render(<AddressField url={url} {...props} />);
  const input = screen.getByRole<HTMLInputElement>("textbox");
  return { onNavigate, input, setUrl: (next: string) => rerender(<AddressField url={next} {...props} />) };
}

describe("AddressField", () => {
  afterEach(cleanup);

  it("shows the page title at rest and the address while focused", () => {
    const { input } = renderField("https://a.test/1");
    expect(input.value).toBe("Page — a.test");

    fireEvent.focus(input);
    expect(input.value).toBe("https://a.test/1");
  });

  it("navigates to the normalized typed address, and to nothing when cleared", () => {
    const { input, onNavigate } = renderField("https://a.test/1");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "https://c.test" } });
    fireEvent.submit(input);
    expect(onNavigate).toHaveBeenLastCalledWith("https://c.test");

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: " " } });
    fireEvent.submit(input);
    expect(onNavigate).toHaveBeenLastCalledWith("");
  });

  it("walks history in the order shown, newest first per host, and opens the highlighted entry", () => {
    const { input, onNavigate } = renderField();
    fireEvent.focus(input);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "a.test",
      "Secondhttps://a.test/2",
      "Firsthttps://a.test/1",
      "b.test",
      "Thirdhttps://b.test/",
    ]);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.submit(input);
    expect(onNavigate).toHaveBeenLastCalledWith("https://a.test/1");
  });

  it("follows the page when it moves, dropping text left in the field", () => {
    vi.useFakeTimers();
    const { input, setUrl } = renderField("https://a.test/1");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "half typed" } });
    fireEvent.blur(input);
    act(() => vi.runAllTimers());
    vi.useRealTimers();

    setUrl("https://b.test/");
    fireEvent.focus(input);
    expect(input.value).toBe("https://b.test/");
  });
});
