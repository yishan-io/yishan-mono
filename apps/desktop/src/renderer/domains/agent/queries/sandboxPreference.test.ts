import { describe, expect, it } from "vitest";
import { isDomainAllowed, networkModeOf, sandboxPreference } from "./sandboxPreference";

describe("sandboxPreference", () => {
  it.each([
    undefined,
    [],
    { write: { mode: "strict", folders: "x" }, network: { mode: 1, domains: {} }, projects: null },
  ])("is off with empty lists for what is missing or invalid: %j", (stored) => {
    expect(sandboxPreference.parse(stored)).toEqual({
      write: { mode: "off", folders: [] },
      network: { mode: "off", domains: [] },
      projects: {},
    });
  });

  it("keeps a project without a mode, which uses the one of all projects", () => {
    const stored = {
      write: { mode: "record", folders: ["/a", 1] },
      network: { mode: "enforce", domains: ["a.com", 1] },
      projects: { p: { write: { folders: ["/b"] }, network: { domains: ["b.com"] } } },
    };
    const settings = sandboxPreference.parse(stored);
    expect(settings).toEqual({
      write: { mode: "record", folders: ["/a"] },
      network: { mode: "enforce", domains: ["a.com"] },
      projects: {
        p: { write: { mode: undefined, folders: ["/b"] }, network: { mode: undefined, domains: ["b.com"] } },
      },
    });
    expect(networkModeOf(settings, "p")).toBe("enforce");
  });
});

describe("isDomainAllowed", () => {
  const settings = sandboxPreference.parse({
    network: { domains: ["a.com", "*.b.com"] },
    projects: { p: { network: { domains: ["c.com"] } } },
  });

  it.each([
    ["a.com", true],
    ["x.a.com", false],
    ["b.com", false],
    ["x.y.b.com", true],
    ["notb.com", false],
    ["c.com", true],
  ])("in a project, %s: %s", (domain, allowed) => {
    expect(isDomainAllowed(settings, "p", domain)).toBe(allowed);
  });

  it("keeps a project's domains to that project", () => {
    expect(isDomainAllowed(settings, "other", "c.com")).toBe(false);
  });
});
