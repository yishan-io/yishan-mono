/**
 * Shrink-only debt for architecture.test.ts, recorded when the rules were
 * first enforced. Never add an entry: fix the cycle or split the file. The
 * test also fails when a listed entry no longer occurs, so remove it in the
 * change that fixes it.
 */

/**
 * Top-level units (a Domain, or a root directory such as transport/ or shortcuts/)
 * that import each other, counting static and dynamic imports. Fixes are
 * listed in the desktop cleanup inventory (structure decisions 3 and 4).
 */
export const DOMAIN_CYCLE_DEBT: readonly string[] = [];

/** Files over the limit: 300 lines for .tsx, 500 lines for other files. */
export const OVERSIZED_FILE_DEBT: readonly string[] = [];

/**
 * Files that build react-query keys as literal arrays instead of using a
 * Domain queries/ key factory. Each goes away as its data migrates.
 */
export const QUERY_KEY_LITERAL_DEBT: readonly string[] = [];

/**
 * Feature components with more than 8 props, as "file:PropsType". These are
 * controlled editors (value, change and submit events) that other features embed.
 */
export const WIDE_PROPS_DEBT: readonly string[] = [
  "domains/agent/features/agent-chat/chat/composer/RichComposer.tsx:RichComposerProps",
  "domains/files/features/file-editor/FileEditor.tsx:FileEditorProps",
  "domains/files/features/file-editor/excalidraw/ExcalidrawFileEditor.tsx:ExcalidrawFileEditorProps",
];

/** ui/common components that only one file uses. */
export const SINGLE_USE_UI_DEBT: readonly string[] = [
  "ui/common/AppMenuTriggerButton.tsx",
  "ui/common/StatCard.tsx",
  "ui/common/TabBarItem.tsx",
  "ui/common/VirtualizedMenuValues.tsx",
];
