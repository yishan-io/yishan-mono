import type { AgentSessionModelInfo } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";

import { i18n } from "@/i18n/i18n";

import {
  filterModels,
  groupModelsByProvider,
  isSameModel,
  modelLabel,
  thinkingLevelChoices,
  thinkingLevelLabel,
} from "@/agentChat/modelChoice";

const model = (fields: Partial<AgentSessionModelInfo>): AgentSessionModelInfo => ({
  provider: "anthropic",
  id: "opus",
  name: "Opus",
  reasoning: true,
  supportsImages: true,
  ...fields,
});

describe("modelLabel", () => {
  it("names the provider and model, a custom endpoint by its own name", () => {
    expect(modelLabel(model({}))).toBe("anthropic/Opus");
    expect(modelLabel(model({ provider: "litellm", custom: true, providerName: "Work gateway" }))).toBe(
      "Work gateway/Opus",
    );
    expect(modelLabel(model({ name: "" }))).toBe("anthropic/opus");
  });
});

describe("isSameModel", () => {
  it("matches id and provider, ignoring the provider's case", () => {
    expect(isSameModel(model({ provider: "Anthropic" }), model({}))).toBe(true);
    expect(isSameModel(model({ provider: "openai" }), model({}))).toBe(false);
    expect(isSameModel(null, model({}))).toBe(false);
  });
});

describe("thinkingLevelChoices", () => {
  it("offers every level for a reasoning model", () => {
    expect(thinkingLevelChoices(model({}))).toEqual(["off", "minimal", "low", "medium", "high", "xhigh", "max"]);
  });

  it("offers none for a model that does not reason", () => {
    expect(thinkingLevelChoices(model({ reasoning: false }))).toEqual([]);
  });

  it("offers a Claude Code model's own effort levels", () => {
    expect(thinkingLevelChoices(model({ thinkingLevels: ["low", "high", "max"] }))).toEqual(["low", "high", "max"]);
  });
});

describe("groupModelsByProvider", () => {
  it("keeps the listed order within and across providers", () => {
    const groups = groupModelsByProvider([
      model({ id: "a" }),
      model({ provider: "openai", id: "b" }),
      model({ id: "c" }),
    ]);
    expect(groups.map(([provider, models]) => [provider, models.map((entry) => entry.id)])).toEqual([
      ["anthropic", ["a", "c"]],
      ["openai", ["b"]],
    ]);
  });

  it("returns no groups for no models", () => {
    expect(groupModelsByProvider([])).toEqual([]);
  });
});

describe("thinkingLevelLabel", () => {
  it("names a known level and keeps an unknown one", () => {
    expect(thinkingLevelLabel("xhigh", i18n.getFixedT("en"))).toBe("Extra high");
    expect(thinkingLevelLabel("xhigh", i18n.getFixedT("zh"))).toBe("超高");
    expect(thinkingLevelLabel("turbo", i18n.getFixedT("en"))).toBe("turbo");
  });
});

describe("filterModels", () => {
  const models = [
    model({ provider: "anthropic", id: "claude-opus-4", name: "Claude Opus 4" }),
    model({ provider: "openai", id: "gpt-5", name: "GPT-5" }),
    model({ provider: "litellm", id: "team-opus", name: "", custom: true, providerName: "Team gateway" }),
  ];
  const ids = (query: string) => filterModels(models, query).map((entry) => entry.id);

  it("keeps every model for an empty query", () => {
    expect(ids("  ")).toEqual(["claude-opus-4", "gpt-5", "team-opus"]);
  });

  it("matches the name, id and provider, case aside, in the computer's order", () => {
    expect(ids("OPUS")).toEqual(["claude-opus-4", "team-opus"]);
    expect(ids("openai")).toEqual(["gpt-5"]);
    expect(ids("gateway")).toEqual(["team-opus"]);
  });

  it("needs every word of the query", () => {
    expect(ids("anthropic opus")).toEqual(["claude-opus-4"]);
    expect(ids("opus gpt")).toEqual([]);
  });
});
