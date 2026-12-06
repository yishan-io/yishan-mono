import { type TabFocusRequest, useTabs } from "@renderer/app/contracts/tabs";
import { type RefObject, useEffect } from "react";

type Options = {
  sessionKey: string;
  /** The page is shown; a request waits until it is. */
  active: boolean;
  /** The page has no address yet. */
  isBlank: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
};

/** A blank page whose tab was just revealed focuses its address field, so an address can be typed at once. */
export function useAddressFieldFocus({ sessionKey, active, isBlank, inputRef }: Options): void {
  const tabFocus = useTabs().focus;

  useEffect(() => {
    const apply = (tabId: string, request: TabFocusRequest) => {
      if (tabId !== sessionKey || request.target !== "browser-address" || !active) return;
      tabFocus.consume(sessionKey);
      if (isBlank) inputRef.current?.focus();
    };
    const pending = tabFocus.get(sessionKey);
    if (pending) apply(sessionKey, pending);
    return tabFocus.subscribe(apply);
  }, [active, inputRef, isBlank, sessionKey, tabFocus]);
}
