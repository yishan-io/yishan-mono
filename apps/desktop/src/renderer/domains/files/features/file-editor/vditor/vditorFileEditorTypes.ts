/** Public props and imperative handle of `VditorFileEditor`. */

export interface VditorFileEditorProps {
  /** File path — remount is driven by `key={path}` at the call site. */
  path: string;
  /** Markdown content for the file. */
  content: string;
  /** When true, the editor is read-only and suppresses change emissions. */
  isDeleted: boolean;
  /**
   * When true, the editor is view-only (user toggled from the toolbar):
   * contenteditable is off and emissions are suppressed, but external
   * content changes still apply so the view stays current.
   */
  readOnly?: boolean;
  /**
   * Incremented by the parent to request focus on the editor.
   * Initial value must be 0 to avoid focusing on mount.
   */
  focusRequestKey?: number;
  /** Whether the editor should use dark theme styling. */
  isDark: boolean;
  /** Called on every user-initiated content change. */
  onContentChange: (content: string) => void;
}

/** Imperative handle exposed to parent components via ref. */
export interface VditorFileEditorHandle {
  /**
   * Synchronously returns the current editor content and flushes any pending
   * change to `onContentChange`. Use before Cmd+S to ensure the saved content
   * matches the editor rather than a stale listener emission.
   */
  flushNow: () => string;
}
