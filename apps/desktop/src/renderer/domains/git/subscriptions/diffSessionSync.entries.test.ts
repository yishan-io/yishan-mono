// @vitest-environment jsdom

import { applyEntryDeleted, applyEntryRenamed } from "@renderer/domains/files";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { diffSessionKey, diffSessionStore } from "../state/diffSessionStore";
import { startDiffSessionSync } from "./diffSessionSync";

const initial = diffSessionStore.getState();
const keys = () => Object.keys(diffSessionStore.getState().sessions).sort();

describe("diffSessionSync", () => {
  let stop: () => void;

  beforeEach(() => {
    for (const [workspaceId, path] of [
      ["w1", "src/a.ts"],
      ["w1", "keep.ts"],
      ["w2", "src/a.ts"],
    ] as const) {
      diffSessionStore.getState().open({
        workspaceId,
        path,
        source: { kind: "workspace" },
        oldContent: "",
        newContent: "",
        preview: false,
      });
    }
    stop = startDiffSessionSync();
  });

  afterEach(() => {
    stop();
    diffSessionStore.setState(initial, true);
  });

  it("re-keys the diffs of a renamed entry, in its workspace only", () => {
    applyEntryRenamed("w1", "src", "lib");

    expect(keys()).toEqual(
      [diffSessionKey("w1", "keep.ts"), diffSessionKey("w1", "lib/a.ts"), diffSessionKey("w2", "src/a.ts")].sort(),
    );
    expect(diffSessionStore.getState().sessions[diffSessionKey("w1", "lib/a.ts")]?.replaces).toBe(
      diffSessionKey("w1", "src/a.ts"),
    );
  });

  it("closes the diffs of a deleted entry, in its workspace only", () => {
    applyEntryDeleted("w1", "src", true);

    expect(keys()).toEqual([diffSessionKey("w1", "keep.ts"), diffSessionKey("w2", "src/a.ts")].sort());
  });

  it("stops following the file tree after teardown", () => {
    stop();
    applyEntryDeleted("w1", "src", true);

    expect(keys()).toHaveLength(3);
  });
});
