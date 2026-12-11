// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ModelLabel } from "./ModelLabel";

vi.mock("../../hooks/useModels", () => ({
  useModels: () => ({ models: [{ id: "opus", name: "Claude Opus", provider: "anthropic" }] }),
}));

describe("ModelLabel", () => {
  it("names a listed model with its provider, and one no longer listed by its id", () => {
    render(
      <>
        <ModelLabel modelId="opus" agent="claude" />
        <ModelLabel modelId="deepseek/deepseek-flash" />
      </>,
    );

    expect(screen.getByText("Anthropic/Claude Opus")).toBeTruthy();
    expect(screen.getByText("DeepSeek/deepseek-flash")).toBeTruthy();
  });
});
