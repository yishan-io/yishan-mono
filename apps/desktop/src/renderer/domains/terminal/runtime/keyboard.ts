import type { Terminal } from "@xterm/xterm";

/** Runs the terminal's own shortcuts; returns whether xterm handles the key. */
export function handleTerminalKey(event: KeyboardEvent, xterm: Pick<Terminal, "clear" | "paste">): boolean {
  // The app's shortcuts handle these.
  if (isCloseTab(event) || isWorkspaceNavigation(event)) return false;

  if (isClearOutput(event)) {
    if (event.type === "keydown") xterm.clear();
    return false;
  }

  // Agents take a line feed as a new line in the prompt.
  if (event.shiftKey && event.key === "Enter") {
    if (event.type === "keydown") xterm.paste("\n");
    return false;
  }

  return true;
}

function isCloseTab(event: KeyboardEvent): boolean {
  return (
    isMacPlatform() &&
    event.type === "keydown" &&
    event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "w"
  );
}

function isWorkspaceNavigation(event: KeyboardEvent): boolean {
  return (
    event.type === "keydown" &&
    event.ctrlKey &&
    event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    (event.key === "j" || event.key === "k")
  );
}

function isClearOutput(event: KeyboardEvent): boolean {
  return (
    isMacPlatform() &&
    event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }

  const userAgentDataPlatform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
    ?.platform;
  const platformHint = (userAgentDataPlatform ?? navigator.userAgent).toLowerCase();
  return platformHint.includes("mac");
}
