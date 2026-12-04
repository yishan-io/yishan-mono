import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { modelQueries } from "./modelQueries";

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls({
    "agent.listModels": async () => ({
      agentKind: "pi",
      models: [{ id: "anthropic/opus", name: "Opus", reasoning: true }],
    }),
    "agentSession.listModels": async () => ({
      models: [{ provider: "openrouter", id: "z/glm", name: "GLM", reasoning: false, supportsImages: false }],
    }),
  }),
);

const scope = { userId: null, daemonId: null, organizationId: null };
const list = (agent: "pi" | "ys") => new QueryClient().fetchQuery(modelQueries.list(scope, agent));

describe("modelQueries.list", () => {
  it("lists each agent's models under their full provider/model id", async () => {
    expect(await list("pi")).toEqual([{ id: "anthropic/opus", name: "Opus", reasoning: true }]);
    expect(await list("ys")).toEqual([
      { id: "openrouter/z/glm", name: "GLM", reasoning: false, provider: "openrouter" },
    ]);
  });
});
