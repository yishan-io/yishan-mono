import { describe, expect, it } from "vitest";
import { sandboxPreference } from "./sandboxPreference";

describe("sandboxPreference", () => {
  it.each([undefined, [], { write: { mode: "strict", folders: "x" }, projects: null }])(
    "is off without folders for what is missing or invalid: %j",
    (stored) => {
      expect(sandboxPreference.parse(stored)).toEqual({ write: { mode: "off", folders: [] }, projects: {} });
    },
  );

  it("keeps a project without a mode, which uses the one of all projects", () => {
    const stored = { write: { mode: "record", folders: ["/a", 1] }, projects: { p: { write: { folders: ["/b"] } } } };
    expect(sandboxPreference.parse(stored)).toEqual({
      write: { mode: "record", folders: ["/a"] },
      projects: { p: { write: { mode: undefined, folders: ["/b"] } } },
    });
  });
});
