/** Another Claude Code process on the computer, outside Yishan's tabs, has the session open; a second must not join it. */
export class ClaudeSessionInUseError extends Error {
  constructor() {
    super("This Claude Code session is open in another window on the computer. Close it there first.");
    this.name = "ClaudeSessionInUseError";
  }
}
