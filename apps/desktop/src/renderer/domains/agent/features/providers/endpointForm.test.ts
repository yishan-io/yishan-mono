import { describe, expect, it } from "vitest";
import {
  type EndpointForm,
  buildEndpointInput,
  createEndpointForm,
  mergeDiscoveredModels,
  parseHeaders,
} from "./endpointForm";

function validForm(overrides: Partial<EndpointForm> = {}): EndpointForm {
  return {
    name: " Acme GW ",
    baseUrl: " https://llm.acme.test/v1 ",
    api: "openai-completions",
    apiKey: "",
    headersText: "",
    models: [{ id: " team/gpt-x ", contextWindow: "200000", isReasoning: true, hasImages: false }],
    ...overrides,
  };
}

describe("parseHeaders", () => {
  it("reads one header per line and skips blank lines", () => {
    expect(parseHeaders("X-Team: core\n\n  X-Route:  a:b  ")).toEqual({ "X-Team": "core", "X-Route": "a:b" });
  });

  it("rejects a line without a header name", () => {
    expect(parseHeaders("X-Team core")).toBeNull();
    expect(parseHeaders(": value")).toBeNull();
    expect(parseHeaders("X Team: value")).toBeNull();
  });
});

describe("buildEndpointInput", () => {
  it("builds the trimmed input and keeps the edited id", () => {
    expect(buildEndpointInput(validForm({ headersText: "X-Team: core" }), "acme-gw")).toEqual({
      input: {
        id: "acme-gw",
        name: "Acme GW",
        baseUrl: "https://llm.acme.test/v1",
        api: "openai-completions",
        headers: { "X-Team": "core" },
        models: [{ id: "team/gpt-x", contextWindow: 200000, reasoning: true }],
      },
    });
  });

  it.each<[string, Partial<EndpointForm>]>([
    ["nameRequired", { name: " " }],
    ["baseUrlInvalid", { baseUrl: "llm.acme.test" }],
    ["baseUrlInvalid", { baseUrl: "ftp://llm.acme.test" }],
    ["headerInvalid", { headersText: "no colon" }],
    ["modelsRequired", { models: [{ id: " ", contextWindow: "", isReasoning: false, hasImages: false }] }],
    ["contextInvalid", { models: [{ id: "m", contextWindow: "12k", isReasoning: false, hasImages: false }] }],
  ])("reports %s", (error, overrides) => {
    expect(buildEndpointInput(validForm(overrides))).toEqual({ error });
  });
});

describe("createEndpointForm", () => {
  it("round-trips an endpoint, keeping fields the dialog does not edit", () => {
    const form = createEndpointForm({
      id: "acme-gw",
      name: "Acme GW",
      baseUrl: "https://llm.acme.test/v1",
      api: "anthropic-messages",
      headers: { "X-Team": "core" },
      models: [{ id: "claude-x", name: "Claude X", maxTokens: 8192, images: true }],
      hasKey: true,
    });
    expect(form.headersText).toBe("X-Team: core");
    expect(form.apiKey).toBe("");
    expect(buildEndpointInput(form, "acme-gw")).toEqual({
      input: {
        id: "acme-gw",
        name: "Acme GW",
        baseUrl: "https://llm.acme.test/v1",
        api: "anthropic-messages",
        headers: { "X-Team": "core" },
        models: [{ id: "claude-x", name: "Claude X", maxTokens: 8192, images: true }],
      },
    });
  });
});

describe("mergeDiscoveredModels", () => {
  it("appends models not listed yet and drops blank rows", () => {
    const rows = [
      { id: "a", contextWindow: "", isReasoning: false, hasImages: false },
      { id: "", contextWindow: "", isReasoning: false, hasImages: false },
    ];
    expect(mergeDiscoveredModels(rows, [{ id: "a" }, { id: "b", name: "B" }]).map((row) => row.id)).toEqual(["a", "b"]);
  });
});
