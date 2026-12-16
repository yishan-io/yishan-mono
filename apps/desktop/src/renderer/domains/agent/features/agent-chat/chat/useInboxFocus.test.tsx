// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { composerInboxStore } from "../../../state/composerInboxStore";
import type { RichComposerHandle } from "./composer/RichComposer";
import { useInboxFocus } from "./useInboxFocus";

const initialInbox = composerInboxStore.getState();

afterEach(() => {
  cleanup();
  composerInboxStore.setState(initialInbox, true);
});

function renderFocus(canFocus: boolean) {
  const composer: RichComposerHandle = { focus: vi.fn(), focusAtEnd: vi.fn(), submit: vi.fn() };
  const view = renderHook(
    (props: { canFocus: boolean }) => useInboxFocus("chat", { current: composer }, props.canFocus),
    {
      initialProps: { canFocus },
    },
  );
  return { composer, view };
}

describe("useInboxFocus", () => {
  it("focuses the composer at the end once it has taken the waiting text", () => {
    const { composer } = renderFocus(true);
    act(() => {
      composerInboxStore.getState().pushText("chat", "> quote\n\n");
      composerInboxStore.getState().requestFocus("chat");
    });
    expect(composer.focusAtEnd).not.toHaveBeenCalled();

    act(() => composerInboxStore.getState().clearText("chat"));

    expect(composer.focusAtEnd).toHaveBeenCalledTimes(1);
    expect(composerInboxStore.getState().focusRequested.chat).toBeUndefined();
  });

  it("keeps the request until the composer can take the focus", () => {
    const { composer, view } = renderFocus(false);
    act(() => composerInboxStore.getState().requestFocus("chat"));
    expect(composer.focusAtEnd).not.toHaveBeenCalled();

    view.rerender({ canFocus: true });
    expect(composer.focusAtEnd).toHaveBeenCalledTimes(1);
  });

  it("ignores requests for other chats", () => {
    const { composer } = renderFocus(true);
    act(() => composerInboxStore.getState().requestFocus("other"));

    expect(composer.focusAtEnd).not.toHaveBeenCalled();
  });
});
