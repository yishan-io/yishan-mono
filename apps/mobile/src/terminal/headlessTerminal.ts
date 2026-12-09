import type { Terminal as TerminalType } from "@xterm/headless";

/**
 * xterm reads navigator.userAgent and navigator.platform when it loads,
 * outside Node; React Native's navigator has neither. They are filled in
 * before xterm is loaded, which is why it is required here and not imported.
 */
function prepareNavigator(): void {
  const target = globalThis as { navigator?: { userAgent?: string; platform?: string } };
  target.navigator ??= {};
  target.navigator.userAgent ??= "ReactNative";
  target.navigator.platform ??= "";
}

prepareNavigator();

const { Terminal } = require("@xterm/headless") as { Terminal: typeof TerminalType };

export { Terminal };
