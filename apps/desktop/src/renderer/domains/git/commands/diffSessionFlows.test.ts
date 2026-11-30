import { afterEach, describe, expect, it } from "vitest";
import { diffSessionKey, diffSessionStore } from "../state/diffSessionStore";
import { openDiff } from "./diffSessionFlows";

const initial = diffSessionStore.getState();

afterEach(() => {
  diffSessionStore.setState(initial, true);
});

describe("openDiff", () => {
  const base = {
    workspaceId: "w1",
    path: "src/a.ts",
    source: { kind: "workspace" } as const,
    changeKind: "modified" as const,
    additions: 2,
    deletions: 1,
  };

  it("opens a session with the content it is given", () => {
    const key = openDiff({ ...base, oldContent: "o", newContent: "n", preview: true });

    expect(key).toBe(diffSessionKey("w1", "src/a.ts"));
    expect(diffSessionStore.getState().sessions[key]).toMatchObject({
      oldContent: "o",
      newContent: "n",
      preview: true,
    });
  });

  it("shows placeholder content while the real content is not known, for the side that is missing", () => {
    const key = openDiff({ ...base });
    const placeholder = diffSessionStore.getState().sessions[key];
    expect(placeholder?.oldContent).toContain("// src/a.ts");
    expect(placeholder?.newContent).toContain("// src/a.ts");
    expect(placeholder?.preview).toBe(false);

    const half = openDiff({ ...base, path: "b.ts", oldContent: "o" });
    expect(diffSessionStore.getState().sessions[half]?.oldContent).toBe("o");
    expect(diffSessionStore.getState().sessions[half]?.newContent).toContain("// b.ts");
  });
});
