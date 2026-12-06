import { afterEach, expect, it } from "vitest";
import { composerInboxStore } from "./composerInboxStore";

const initialState = composerInboxStore.getState();

afterEach(() => {
  composerInboxStore.setState(initialState, true);
});

it("queues attachments per chat in order and drops them when cleared", () => {
  const first = { kind: "element" as const, id: "a", label: "div", content: "first" };
  const second = { kind: "element" as const, id: "b", label: "span", content: "second" };
  composerInboxStore.getState().push("chat", [first]);
  composerInboxStore.getState().push("chat", [second]);
  composerInboxStore.getState().push("chat", []);

  expect(composerInboxStore.getState().pending.chat).toEqual([first, second]);
  composerInboxStore.getState().clear("chat");
  expect(composerInboxStore.getState().pending.chat).toBeUndefined();
});
