import type { AgentChatAttachment, AgentChatComposer } from "@renderer/app/contracts/agentChat";
import { getWorkspace } from "@renderer/domains/workspace";
import { browserSessionStore } from "../../state/browserSessionStore";
import { type PickedElement, describePickedElement, labelOf, visibleBoxOf } from "./pickedElement";

/** The widest element capture sent to the agent; wider ones are scaled down. */
const MAX_CAPTURE_WIDTH = 1280;

/**
 * Sends a picked element to the agent chat of the page's workspace: its
 * description and, when part of it is on screen, a capture of it.
 */
export async function sendPickedElement(
  composer: AgentChatComposer,
  webview: Electron.WebviewTag,
  sessionKey: string,
  element: PickedElement,
): Promise<void> {
  const workspaceId = browserSessionStore.getState().sessions[sessionKey]?.workspaceId;
  if (!workspaceId) throw new Error("The browser page is closed");
  const label = labelOf(element);
  const content = describePickedElement(element, { url: webview.getURL(), title: webview.getTitle() });
  const attachments: AgentChatAttachment[] = [{ kind: "element", label, content }];
  // A page that cannot be captured still sends the description.
  const capture = await captureElement(webview, element).catch(() => undefined);
  if (capture) attachments.push({ kind: "image", name: `${label}.png`, mimeType: "image/png", data: capture });
  composer.attach({ workspaceId, cwd: getWorkspace(workspaceId)?.localPath ?? "", attachments });
}

/** The visible part of the element as base64 PNG; undefined when none of it is visible. */
async function captureElement(webview: Electron.WebviewTag, element: PickedElement): Promise<string | undefined> {
  const box = visibleBoxOf(element);
  if (!box) return undefined;
  let image = await webview.capturePage({ x: box.left, y: box.top, width: box.width, height: box.height });
  if (image.isEmpty()) return undefined;
  if (image.getSize().width > MAX_CAPTURE_WIDTH) image = image.resize({ width: MAX_CAPTURE_WIDTH });
  const url = image.toDataURL();
  return url.slice(url.indexOf(",") + 1) || undefined;
}
