// @vitest-environment jsdom

import { type TabFocusRequest, type TabsApi, TabsProvider, inertTabsApi } from "@renderer/app/contracts/tabs";
import { cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { useAddressFieldFocus } from "./useAddressFieldFocus";

const REQUEST: TabFocusRequest = { target: "browser-address", kind: "auto" };

/** A tabs API with one pending request per tab and listeners that can be told about new ones. */
function createTabsApi() {
  const pending = new Map<string, TabFocusRequest>();
  const listeners = new Set<(tabId: string, request: TabFocusRequest) => void>();
  const api: TabsApi = {
    ...inertTabsApi,
    focus: {
      get: (tabId) => pending.get(tabId),
      consume: (tabId) => pending.delete(tabId),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
  const request = (tabId: string) => {
    pending.set(tabId, REQUEST);
    for (const listener of [...listeners]) listener(tabId, REQUEST);
  };
  return { api, pending, request };
}

function Field({ active, isBlank }: { active: boolean; isBlank: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  useAddressFieldFocus({ sessionKey: "page-1", active, isBlank, inputRef });
  return <input ref={inputRef} aria-label="address" />;
}

function renderField(api: TabsApi, props: { active: boolean; isBlank: boolean }) {
  const result = render(
    <TabsProvider value={api}>
      <Field {...props} />
    </TabsProvider>,
  );
  const rerender = (next: { active: boolean; isBlank: boolean }) =>
    result.rerender(
      <TabsProvider value={api}>
        <Field {...next} />
      </TabsProvider>,
    );
  return { input: result.getByLabelText("address"), rerender };
}

afterEach(cleanup);

describe("useAddressFieldFocus", () => {
  it("focuses the address field of a blank page when its tab is revealed", () => {
    const tabs = createTabsApi();
    const { input } = renderField(tabs.api, { active: true, isBlank: true });

    tabs.request("page-1");

    expect(document.activeElement).toBe(input);
    expect(tabs.pending.has("page-1")).toBe(false);
  });

  it("takes a request made before the page was shown once it is", () => {
    const tabs = createTabsApi();
    const { input, rerender } = renderField(tabs.api, { active: false, isBlank: true });
    tabs.request("page-1");
    expect(document.activeElement).not.toBe(input);

    rerender({ active: true, isBlank: true });

    expect(document.activeElement).toBe(input);
  });

  it("leaves the focus alone on a page that has an address", () => {
    const tabs = createTabsApi();
    const { input } = renderField(tabs.api, { active: true, isBlank: false });

    tabs.request("page-1");

    expect(document.activeElement).not.toBe(input);
    expect(tabs.pending.has("page-1")).toBe(false);
  });
});
