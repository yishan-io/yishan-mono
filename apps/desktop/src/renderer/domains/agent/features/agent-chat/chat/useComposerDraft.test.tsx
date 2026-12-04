import { AttachmentBlock } from "@renderer/ui/agent/AttachmentBlock";

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sendAgentPrompt } from "../../../runtime/piCommands";
import { agentChatStore } from "../../../state/agentChatStore";
import { useComposerDraft } from "./useComposerDraft";

vi.mock("../../../runtime/piCommands", () => ({
  sendAgentPrompt: vi.fn(),
  abortAgent: vi.fn(),
  compactAgent: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const input = {
  tabId: "image-tab",
  slashCommands: [],
};

beforeEach(() => {
  agentChatStore.getState().removeSession("image-tab");
  agentChatStore.getState().initSession("image-tab", "image-tab");
  // Not the first prompt, so sending does not title the chat.
  agentChatStore.setState((state) => ({
    sessionsByTabId: {
      ...state.sessionsByTabId,
      "image-tab": { ...state.sessionsByTabId["image-tab"], messages: [{ role: "user", content: "earlier" }] } as never,
    },
  }));
});

it("blocks pending reads, previews/removes images, sends image-only raw data and retains failed sends", async () => {
  const { result } = renderHook(() => useComposerDraft(input));
  act(() => result.current.addImages([new File(["image"], "clip.png", { type: "image/png" })]));
  await act(async () => {
    expect(await result.current.handleSubmit("")).toBe(false);
  });

  expect(sendAgentPrompt).not.toHaveBeenCalled();
  await waitFor(() => expect(result.current.attachments[0]).toMatchObject({ data: "aW1hZ2U=" }));
  const attachment = result.current.attachments[0];
  if (!attachment) throw new Error("Missing image attachment");
  const onRemove = vi.fn();
  render(<AttachmentBlock attachment={attachment} onRemove={onRemove} />);
  expect(screen.getByRole("img").getAttribute("src")).toBe("data:image/png;base64,aW1hZ2U=");
  fireEvent.click(screen.getByRole("button", { name: "agentChat.attachment.removeImage" }));
  expect(onRemove).toHaveBeenCalledWith(attachment.id);
  vi.mocked(sendAgentPrompt).mockRejectedValueOnce(new Error("offline"));
  await act(async () => {
    expect(await result.current.handleSubmit("")).toBe(false);
  });

  expect(result.current.attachments).toHaveLength(1);
  vi.mocked(sendAgentPrompt).mockResolvedValueOnce(undefined);
  await act(async () => {
    expect(await result.current.handleSubmit("")).toBe(true);
  });

  expect(sendAgentPrompt).toHaveBeenLastCalledWith({
    tabId: "image-tab",
    sessionId: "image-tab",
    message: "",
    images: [{ type: "image", data: "aW1hZ2U=", mimeType: "image/png" }],
  });

  expect(result.current.attachments).toHaveLength(0);
});

it("surfaces read errors and blocks sending instead of dropping the image", async () => {
  vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(function (this: FileReader) {
    this.dispatchEvent(new ProgressEvent("error"));
  });
  const { result } = renderHook(() => useComposerDraft(input));
  act(() => result.current.addImages([new File(["image"], "bad.png", { type: "image/png" })]));
  await waitFor(() => expect(result.current.attachments[0]).toMatchObject({ error: expect.stringContaining("read") }));
  await act(async () => {
    expect(await result.current.handleSubmit("hello")).toBe(false);
  });

  expect(agentChatStore.getState().sessionsByTabId["image-tab"]?.turnError).toBeTruthy();
  const failed = result.current.attachments[0];
  if (!failed) throw new Error("Missing failed attachment");
  act(() => result.current.removeAttachment(failed.id));
  expect(result.current.attachments).toHaveLength(0);
});

it("forgets a removed pending image and allows text submit without stale read errors", async () => {
  let pending: FileReader | undefined;
  vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(function (this: FileReader) {
    pending = this;
  });
  const { result } = renderHook(() => useComposerDraft(input));
  act(() => result.current.addImages([new File(["image"], "pending.png", { type: "image/png" })]));
  const id = result.current.attachments[0]?.id;
  if (!id || !pending) throw new Error("Missing pending image");
  const staleError = pending.onerror;
  act(() => result.current.removeAttachment(id));
  vi.mocked(sendAgentPrompt).mockResolvedValueOnce(undefined);
  await act(async () => {
    expect(await result.current.handleSubmit("hello")).toBe(true);
  });
  pending.addEventListener("error", function (event) {
    staleError?.call(this, event);
  });

  act(() => {
    pending?.dispatchEvent(new ProgressEvent("error"));
  });

  expect(result.current.attachments).toEqual([]);
  expect(agentChatStore.getState().sessionsByTabId["image-tab"]?.turnError).toBeFalsy();
});

it("ignores images still read when the chat closes", () => {
  const readers: FileReader[] = [];
  vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(function (this: FileReader) {
    readers.push(this);
  });
  const { result, unmount } = renderHook(() => useComposerDraft(input));
  act(() => result.current.addImages([new File(["image"], "pending.png", { type: "image/png" })]));
  const reader = readers[0];
  if (!reader) throw new Error("Missing reader");
  const staleError = reader.onerror;
  unmount();
  reader.addEventListener("error", function (event) {
    staleError?.call(this, event);
  });

  act(() => {
    reader.dispatchEvent(new ProgressEvent("error"));
  });

  expect(agentChatStore.getState().sessionsByTabId["image-tab"]?.turnError).toBeFalsy();
});
