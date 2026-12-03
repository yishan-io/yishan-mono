import { rendererQueryClient } from "@renderer/query/queryClient";
import { afterEach, describe, expect, it, vi } from "vitest";
import { browserHistoryQuery } from "../queries/browserHistory";
import { addHistoryEntry } from "./historyMutations";

const append = vi.hoisted(() => vi.fn());
vi.mock("@renderer/transport/host/bridge", () => ({ getDesktopHostBridge: () => ({ history: { append } }) }));

const history = () => rendererQueryClient.getQueryData(browserHistoryQuery.queryKey);

afterEach(() => {
  rendererQueryClient.clear();
  append.mockClear();
});

describe("addHistoryEntry", () => {
  it("saves a visit and adds it to its host, newest host first", () => {
    rendererQueryClient.setQueryData(browserHistoryQuery.queryKey, []);

    addHistoryEntry("https://a.test/1", "First");
    addHistoryEntry("https://b.test/", "");
    addHistoryEntry("https://a.test/2", "Second", "icon.png");

    expect(append).toHaveBeenCalledTimes(3);
    expect(history()).toMatchObject([
      { host: "b.test", entries: [{ url: "https://b.test/", title: "https://b.test/" }] },
      { host: "a.test", faviconUrl: "icon.png", entries: [{ title: "First" }, { title: "Second" }] },
    ]);
  });

  it("updates a known page and keeps its title when the visit has none", () => {
    rendererQueryClient.setQueryData(browserHistoryQuery.queryKey, []);

    addHistoryEntry("https://a.test/", "First");
    addHistoryEntry("https://a.test/", "", "icon.png");

    expect(history()).toMatchObject([{ entries: [{ title: "First", faviconUrl: "icon.png" }] }]);
    expect(history()?.[0]?.entries).toHaveLength(1);
  });

  it("only saves a visit while the history is not loaded, and ignores blank pages", () => {
    addHistoryEntry("https://a.test/", "First");
    addHistoryEntry(" ", "Blank");

    expect(append).toHaveBeenCalledOnce();
    expect(history()).toBeUndefined();
  });
});
