import { AttachmentBlock } from "@renderer/ui/agent/AttachmentBlock";

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askSideQuestion } from "../../../mutations/sideQuestionMutations";
import { sendYsPrompt } from "../../../runtime/ysCommands";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { composerInboxStore } from "../../../state/composerInboxStore";
import { sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { useComposerDraft } from "./useComposerDraft";

vi.mock("../../../runtime/ysCommands", () => ({
  sendYsPrompt: vi.fn(),
  abortYsRun: vi.fn(),
  compactYsSession: vi.fn(),
}));
vi.mock("../../../mutations/sideQuestionMutations", () => ({ askSideQuestion: vi.fn() }));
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

  expect(sendYsPrompt).not.toHaveBeenCalled();
  await waitFor(() => expect(result.current.attachments[0]).toMatchObject({ data: "aW1hZ2U=" }));
  const attachment = result.current.attachments[0];
  if (!attachment) throw new Error("Missing image attachment");
  const onRemove = vi.fn();
  render(<AttachmentBlock attachment={attachment} onRemove={onRemove} />);
  expect(screen.getByRole("img").getAttribute("src")).toBe("data:image/png;base64,aW1hZ2U=");
  fireEvent.click(screen.getByRole("button", { name: "agentChat.attachment.removeImage" }));
  expect(onRemove).toHaveBeenCalledWith(attachment.id);
  vi.mocked(sendYsPrompt).mockRejectedValueOnce(new Error("offline"));
  await act(async () => {
    expect(await result.current.handleSubmit("")).toBe(false);
  });

  expect(result.current.attachments).toHaveLength(1);
  vi.mocked(sendYsPrompt).mockResolvedValueOnce(undefined);
  await act(async () => {
    expect(await result.current.handleSubmit("")).toBe(true);
  });

  expect(sendYsPrompt).toHaveBeenLastCalledWith({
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
  vi.mocked(sendYsPrompt).mockResolvedValueOnce(undefined);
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

it("takes page elements sent to the chat and sends them with the prompt", async () => {
  const element = { kind: "element" as const, id: "el-1", label: "button.save", content: "Element `button.save`" };
  composerInboxStore.getState().push("image-tab", [element]);
  const { result } = renderHook(() => useComposerDraft(input));

  await waitFor(() => expect(result.current.attachments).toEqual([element]));
  expect(composerInboxStore.getState().pending["image-tab"]).toBeUndefined();
  render(<AttachmentBlock attachment={element} onRemove={vi.fn()} />);
  expect(screen.getByText("button.save")).toBeTruthy();

  vi.mocked(sendYsPrompt).mockResolvedValueOnce(undefined);
  await act(async () => {
    expect(await result.current.handleSubmit("Fix this")).toBe(true);
  });

  expect(sendYsPrompt).toHaveBeenLastCalledWith({
    sessionId: "image-tab",
    message: "Fix this\n\nPage elements:\nElement `button.save`",
    images: [],
  });
});

it("sends a Claude chat's commands and mentions as typed", async () => {
  const sessionId = agentSessionStore.getState().open({ workspaceId: "w", cwd: "repo", agent: "claude" });
  agentChatStore.getState().initSession(sessionId, sessionId);
  agentChatStore.setState((state) => ({
    sessionsByTabId: {
      ...state.sessionsByTabId,
      [sessionId]: { ...state.sessionsByTabId[sessionId], messages: [{ role: "user", content: "earlier" }] } as never,
    },
  }));
  const skill = { id: "skill:shout", category: "skill" as const, title: "/shout" };
  const { result } = renderHook(() => useComposerDraft({ tabId: sessionId, slashCommands: [skill] }));
  vi.mocked(sendYsPrompt).mockResolvedValue(undefined);

  for (const prompt of ["/shout hello", "/agents", "@agent-pirate what is 2+2?"]) {
    await act(async () => {
      expect(await result.current.handleSubmit(prompt)).toBe(true);
    });
    expect(sendYsPrompt).toHaveBeenLastCalledWith({ sessionId, message: prompt, images: [] });
  }
  agentSessionStore.getState().remove(sessionId);
  agentChatStore.getState().removeSession(sessionId);
});

it("sends a Yishan agent chat's subagent mention to its main agent as typed", async () => {
  const { result } = renderHook(() => useComposerDraft(input));
  vi.mocked(sendYsPrompt).mockResolvedValue(undefined);

  for (const prompt of ["@agent-explore find the config", "/agent explore find the config"]) {
    await act(async () => {
      expect(await result.current.handleSubmit(prompt)).toBe(true);
    });
    expect(sendYsPrompt).toHaveBeenLastCalledWith({ sessionId: "image-tab", message: prompt, images: [] });
  }
});

it("adds text sent to the chat after the typed draft, without sending it", () => {
  vi.mocked(sendYsPrompt).mockClear();
  const { result } = renderHook(() => useComposerDraft(input));
  act(() => result.current.setDraft("typed"));
  act(() => composerInboxStore.getState().pushText("image-tab", "> quote\n\nanswer"));

  expect(result.current.draft).toBe("typed\n\n> quote\n\nanswer");
  expect(composerInboxStore.getState().pendingText).toEqual({});
  expect(sendYsPrompt).not.toHaveBeenCalled();
});

describe("/btw", () => {
  const setSupport = (unsupportedMethods: string[]) =>
    agentChatStore.setState((state) => ({
      sessionsByTabId: {
        ...state.sessionsByTabId,
        "image-tab": { ...state.sessionsByTabId["image-tab"], hasLoadedState: true, unsupportedMethods } as never,
      },
    }));
  const submit = async (value: string) => {
    const { result } = renderHook(() => useComposerDraft(input));
    let isTaken: boolean | undefined;
    await act(async () => {
      isTaken = await result.current.handleSubmit(value);
    });
    return isTaken;
  };

  beforeEach(() => {
    vi.mocked(sendYsPrompt).mockReset();
    vi.mocked(askSideQuestion).mockReset();
  });

  it("asks at once in the panel instead of sending", async () => {
    setSupport([]);
    vi.mocked(askSideQuestion).mockResolvedValue({ id: "q1" } as never);

    expect(await submit("/btw what is this?")).toBe(true);
    expect(askSideQuestion).toHaveBeenCalledWith({ sessionId: "image-tab", question: "what is this?" });
    expect(sideQuestionPanelStore.getState().panels["image-tab"]).toMatchObject({ isOpen: true });
    expect(sendYsPrompt).not.toHaveBeenCalled();
  });

  it("keeps the draft when asking fails", async () => {
    setSupport([]);
    vi.mocked(askSideQuestion).mockRejectedValue(new Error("busy"));

    expect(await submit("/btw what is this?")).toBe(false);
  });

  it("is an ordinary prompt for an agent without side questions", async () => {
    setSupport(["sideQuestion.ask"]);

    expect(await submit("/btw what is this?")).toBe(true);
    expect(askSideQuestion).not.toHaveBeenCalled();
    expect(sendYsPrompt).toHaveBeenCalledTimes(1);
  });
});
