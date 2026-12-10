import type { PageEvaluateResult } from "../../../shared/contracts/desktopBridge/devtools";
import { getErrorMessage } from "../../../shared/errors/getErrorMessage";

/** Sends one DevTools Protocol command to the page. */
export type SendCommand = (method: string, params?: object) => Promise<unknown>;

const DEFAULT_VALUE_LENGTH = 8192;

/** Selects what an input, a textarea or an editable element holds, so typing replaces it. */
const SELECT_CONTENTS = `function () {
  if (typeof this.select === "function") { this.select(); return; }
  const range = document.createRange();
  range.selectNodeContents(this);
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}`;

type RemoteObject = { type: string; value?: unknown; description?: string; unserializableValue?: string };
type ExceptionDetails = { text: string; exception?: { description?: string } };

/** Runs the expression in the page and returns its value as text. */
export async function evaluate(
  send: SendCommand,
  expression: string,
  maxLength = DEFAULT_VALUE_LENGTH,
): Promise<PageEvaluateResult> {
  const { result, exceptionDetails } = (await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
    replMode: true,
  })) as { result: RemoteObject; exceptionDetails?: ExceptionDetails };

  if (exceptionDetails) {
    throw new Error(`The script threw: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
  }
  const value = textOf(result);
  const truncated = value.length > maxLength;
  return { value: truncated ? value.slice(0, maxLength) : value, type: result.type, truncated };
}

function textOf(result: RemoteObject): string {
  if (result.unserializableValue) return result.unserializableValue;
  if (result.type === "undefined") return "undefined";
  if (result.value === undefined) return result.description ?? result.type;
  return JSON.stringify(result.value, null, 2) ?? String(result.value);
}

/** Clicks the middle of the element, with the mouse, as a user would. */
export async function click(send: SendCommand, ref: number): Promise<void> {
  const { x, y } = await centerOf(send, ref);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1 });
  }
}

/** Focuses the element and types the text; `clear` replaces its contents, `submit` presses Enter. */
export async function type(
  send: SendCommand,
  ref: number,
  text: string,
  options: { clear?: boolean; submit?: boolean } = {},
): Promise<void> {
  await element(send, "DOM.focus", ref);
  if (options.clear) {
    const { object } = (await element(send, "DOM.resolveNode", ref)) as { object: { objectId: string } };
    await send("Runtime.callFunctionOn", { objectId: object.objectId, functionDeclaration: SELECT_CONTENTS });
    if (!text) await pressKey(send, "Backspace", 8);
  }

  if (text) await send("Input.insertText", { text });
  if (options.submit) await pressKey(send, "Enter", 13, "\r");
}

async function pressKey(send: SendCommand, key: string, keyCode: number, text?: string): Promise<void> {
  const fields = { key, code: key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...fields, ...(text ? { text } : {}) });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...fields });
}

/** The middle of the element's first box on screen, after scrolling it into view. */
async function centerOf(send: SendCommand, ref: number): Promise<{ x: number; y: number }> {
  await element(send, "DOM.scrollIntoViewIfNeeded", ref).catch(() => undefined);
  const { quads } = (await element(send, "DOM.getContentQuads", ref)) as { quads: number[][] };
  const quad = quads[0];
  if (!quad) throw new Error(`Element ${ref} is not visible on the page`);
  const xs = [quad[0], quad[2], quad[4], quad[6]] as number[];
  const ys = [quad[1], quad[3], quad[5], quad[7]] as number[];
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** Sends a command about the element; a ref the page no longer has gets a clear error. */
async function element(send: SendCommand, method: string, ref: number): Promise<unknown> {
  try {
    return await send(method, { backendNodeId: ref });
  } catch (error) {
    if (/No node|Could not find node/i.test(getErrorMessage(error))) {
      throw new Error(`Element ${ref} is not on the page any more; take a new snapshot`);
    }
    throw error;
  }
}
