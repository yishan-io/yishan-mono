import { useAgentChatComposer } from "@renderer/app/contracts/agentChat";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { INSPECT_SCRIPT, STOP_SCRIPT } from "./inspectScripts";
import { parsePickedElement } from "./pickedElement";
import { sendPickedElement } from "./sendPickedElement";

/** Picking an element on the page: a click sends it to the workspace's agent chat. */
export function useElementInspector(webviewRef: React.RefObject<Electron.WebviewTag | null>, sessionKey: string) {
  const { t } = useTranslation();
  const composer = useAgentChatComposer();
  const [inspecting, setInspecting] = useState(false);
  const inspectingRef = useRef(false);
  const stopInspectingRef = useRef<(() => void) | null>(null);
  const consoleHandlerRef = useRef<((e: Event) => void) | null>(null);
  const boundWebviewRef = useRef<Electron.WebviewTag | null>(null);

  const startInspecting = useCallback(() => {
    const webview = webviewRef.current;
    if (!webview) return;

    inspectingRef.current = true;
    setInspecting(true);

    const handler = (e: Event) => {
      const element = parsePickedElement((e as { message?: string }).message);
      if (!element) return;
      stopInspectingRef.current?.();
      sendPickedElement(composer, webview, sessionKey, element).then(
        () => showToast({ severity: "success", message: t("common.browser.elementSent") }),
        (error: unknown) =>
          showToast({
            severity: "error",
            message: t("common.browser.elementSendFailed", { error: getErrorMessage(error) }),
          }),
      );
    };

    consoleHandlerRef.current = handler;
    boundWebviewRef.current = webview;
    webview.addEventListener("console-message", handler);
    webview.executeJavaScript(INSPECT_SCRIPT).catch(() => {});
  }, [webviewRef, sessionKey, composer, t]);

  const stopInspecting = useCallback(() => {
    const webview = webviewRef.current ?? boundWebviewRef.current;
    if (webview) {
      webview.executeJavaScript(STOP_SCRIPT).catch(() => {});
      if (consoleHandlerRef.current) {
        webview.removeEventListener("console-message", consoleHandlerRef.current);
      }
    }
    consoleHandlerRef.current = null;
    boundWebviewRef.current = null;
    inspectingRef.current = false;
    setInspecting(false);
  }, [webviewRef]);

  const toggleInspecting = useCallback(() => {
    if (inspectingRef.current) {
      stopInspecting();
    } else {
      startInspecting();
    }
  }, [startInspecting, stopInspecting]);

  stopInspectingRef.current = stopInspecting;

  useEffect(() => {
    return () => {
      const webview = webviewRef.current ?? boundWebviewRef.current;
      if (webview && consoleHandlerRef.current) {
        webview.removeEventListener("console-message", consoleHandlerRef.current);
      }
    };
  }, [webviewRef]);

  return { inspecting, toggleInspecting, startInspecting, stopInspecting };
}
