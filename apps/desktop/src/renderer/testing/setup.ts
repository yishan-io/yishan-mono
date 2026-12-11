/**
 * Global test setup.
 *
 * `monaco-editor` is stubbed via `resolve.alias` in vite.config.ts (test/dev
 * only) because vitest's transform cannot resolve the ESM-only package. No
 * module-level mock is needed here.
 */
import { rendererQueryClient } from "@renderer/query/queryClient";
import { afterAll, afterEach } from "vitest";

// Several ESM-only packages (xterm addons, monaco) carry UMD wrappers that
// reference `self`. Node-environment tests have no `self`; provide it.
if (typeof globalThis.self === "undefined") {
  // @ts-expect-error jsdom-style global shim
  globalThis.self = globalThis;
}

// Daemon data lives in the shared query client; start every test with an
// empty cache, as tests once started with reset stores.
afterEach(() => {
  rendererQueryClient.clear();
});

// Taken before a test can install fake timers.
const realSetImmediate = globalThis.setImmediate;

/** One slice of React's scheduler runs per turn; after unmounting, only a few tasks can be left. */
const REACT_DRAIN_TURNS = 10;

// After a commit, React queues a task (through setImmediate) that reads
// `window`, and unmounting does not cancel it. If a file ends first, vitest
// removes jsdom and the task fails the run with "window is not defined".
// Registered here, this hook runs after the test file's own hooks.
afterAll(async () => {
  if (typeof document === "undefined") {
    return;
  }

  // Testing Library cleans up on its own only with vitest globals, which are
  // off. Load it only when a test left something rendered.
  if (document.body.hasChildNodes()) {
    const { cleanup } = await import("@testing-library/react");
    cleanup();
  }

  for (let turn = 0; turn < REACT_DRAIN_TURNS; turn += 1) {
    await new Promise<void>((resolve) => realSetImmediate(resolve));
  }
});
