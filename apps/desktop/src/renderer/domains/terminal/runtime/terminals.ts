import { TerminalConnection } from "./connection";
import { TerminalScreen } from "./screen";

/** One terminal tab's screen and its connection; both stay alive while its view is not mounted. */
export type Terminal = { screen: TerminalScreen; connection: TerminalConnection };

const terminals = new Map<string, Terminal>();

/** The terminal of a session, created in a view's element and connected the first time. */
export function openTerminal(id: string, container: HTMLElement): Terminal {
  const existing = terminals.get(id);
  if (existing) return existing;

  const screen = new TerminalScreen(container);
  const terminal = { screen, connection: new TerminalConnection(id, screen) };
  terminals.set(id, terminal);
  void terminal.connection.connect();
  return terminal;
}

/** The terminal of a session, if one was opened. */
export function getTerminal(id: string): Terminal | undefined {
  return terminals.get(id);
}

/** Connects every terminal again: the daemon may have restarted, and the streams ended with the connection. */
export function reconnectTerminals(): void {
  for (const { connection } of terminals.values()) connection.reconnect();
}

/** Ends a terminal for good; the daemon's session is not touched. */
export function disposeTerminal(id: string): void {
  const terminal = terminals.get(id);
  if (!terminal) return;
  terminals.delete(id);
  terminal.connection.dispose();
  terminal.screen.dispose();
}

/** Disposes every terminal between tests. */
export function resetTerminalsForTests(): void {
  for (const id of [...terminals.keys()]) disposeTerminal(id);
}
