import { describe, expect, it } from "vitest";
import { toQueryScope } from "./queryScope";

describe("toQueryScope", () => {
  it("trims ids and turns missing values into null", () => {
    expect(toQueryScope({ currentUser: { id: "u1" }, daemonId: " d1 ", selectedOrganizationId: " org-1 " })).toEqual({
      userId: "u1",
      daemonId: "d1",
      organizationId: "org-1",
    });
    expect(toQueryScope({ currentUser: null, daemonId: "  ", selectedOrganizationId: undefined })).toEqual({
      userId: null,
      daemonId: null,
      organizationId: null,
    });
  });
});
