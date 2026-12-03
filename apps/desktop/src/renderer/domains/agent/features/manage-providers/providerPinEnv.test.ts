import { describe, expect, it } from "vitest";
import { getProviderPinEnv } from "./providerPinEnv";

describe("getProviderPinEnv", () => {
  it("derives pin env values from ambient AWS profile sources", () => {
    expect(getProviderPinEnv("amazon-bedrock", "AWS_PROFILE: ai-bedrock")).toEqual({ AWS_PROFILE: "ai-bedrock" });
    // Non-profile sources and providers without env vars cannot be pinned.
    expect(getProviderPinEnv("amazon-bedrock", "AWS access keys")).toBeNull();
    expect(getProviderPinEnv("google-vertex", "gcloud application default credentials")).toBeNull();
    expect(getProviderPinEnv("deepseek", "AWS_PROFILE: ai-bedrock")).toBeNull();
    expect(getProviderPinEnv("amazon-bedrock", undefined)).toBeNull();
  });
});
