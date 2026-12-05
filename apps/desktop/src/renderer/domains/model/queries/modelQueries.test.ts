import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { modelQueries } from "./modelQueries";

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls({
    "agentSession.listModels": async () => ({
      models: [{ provider: "openrouter", id: "z/glm", name: "GLM", reasoning: false, supportsImages: false }],
    }),
  }),
);

describe("modelQueries.list", () => {
  it("lists the Yishan agent's models under their full provider/model id", async () => {
    expect(await new QueryClient().fetchQuery(modelQueries.list({ daemonId: null }))).toEqual([
      { id: "openrouter/z/glm", name: "GLM", reasoning: false, provider: "openrouter" },
    ]);
  });
});
