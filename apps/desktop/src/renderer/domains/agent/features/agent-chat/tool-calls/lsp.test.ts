// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { getLspFixStatusColor, parseLspDiagnosticsSummary, parseLspFixSummary } from "./lsp";
import { parseWorkspaceListCount } from "./workspace";

describe("parseWorkspaceListCount", () => {
  it("returns null for empty string", () => {
    expect(parseWorkspaceListCount("")).toBeNull();
  });

  it("returns null for whitespace-only string", () => {
    expect(parseWorkspaceListCount("   \n  ")).toBeNull();
  });

  it("returns 0 for the no-workspaces plain-text response", () => {
    expect(parseWorkspaceListCount("No workspaces are currently open.")).toBe(0);
  });

  it("returns 0 for the no-workspaces response with a leading newline", () => {
    expect(parseWorkspaceListCount("\nNo workspaces are currently open.")).toBe(0);
  });

  it("returns the array length for a valid JSON workspace array", () => {
    const content = JSON.stringify([
      { id: "ws-1", path: "/tmp/ws1" },
      { id: "ws-2", path: "/tmp/ws2" },
      { id: "ws-3", path: "/tmp/ws3" },
    ]);
    expect(parseWorkspaceListCount(content)).toBe(3);
  });

  it("returns 0 for an empty JSON array", () => {
    expect(parseWorkspaceListCount("[]")).toBe(0);
  });

  it("returns null for valid JSON that is not an array", () => {
    expect(parseWorkspaceListCount('{"workspaces": []}')).toBeNull();
  });

  it("returns null for unparseable JSON that is not the no-workspaces message", () => {
    expect(parseWorkspaceListCount("failed to list workspaces: connection refused")).toBeNull();
  });
});

describe("parseLspDiagnosticsSummary", () => {
  it("returns null for empty text", () => {
    expect(parseLspDiagnosticsSummary("")).toBeNull();
  });

  it("parses a single-server diagnostics header", () => {
    const summary = parseLspDiagnosticsSummary(
      "biome LSP diagnostics: 3 diagnostic(s) across 2 file(s).\n\nsrc/a.ts:1:1: error: message",
    );
    expect(summary).toEqual({ servers: ["biome"], totalDiagnostics: 3, totalFiles: 2 });
  });

  it("parses multiple server sections", () => {
    const summary = parseLspDiagnosticsSummary(
      [
        "biome diagnostics",
        "",
        "biome LSP diagnostics: 3 diagnostic(s) across 2 file(s).",
        "",
        "---",
        "",
        "gopls diagnostics",
        "",
        "gopls LSP diagnostics: 1 diagnostic(s) across 1 file(s).",
      ].join("\n"),
    );
    expect(summary).toEqual({
      servers: ["biome", "gopls"],
      totalDiagnostics: 4,
      totalFiles: 3,
    });
  });

  it("parses a zero-diagnostic run", () => {
    expect(parseLspDiagnosticsSummary("biome LSP diagnostics: 0 diagnostic(s) across 2 file(s).")).toEqual({
      servers: ["biome"],
      totalDiagnostics: 0,
      totalFiles: 2,
    });
  });

  it("returns null when no header line exists", () => {
    expect(parseLspDiagnosticsSummary("Skipped unavailable default LSP server(s): rust-analyzer.")).toBeNull();
  });
});

describe("parseLspFixSummary", () => {
  it("returns null for empty text", () => {
    expect(parseLspFixSummary("")).toBeNull();
  });

  it("parses an updated outcome", () => {
    expect(parseLspFixSummary("biome LSP fix updated src/a.ts.")).toEqual({
      server: "biome",
      status: "updated",
      path: "src/a.ts",
    });
  });

  it("parses a computed-changes outcome", () => {
    expect(parseLspFixSummary("gopls LSP fix computed changes for main.go.")).toEqual({
      server: "gopls",
      status: "computed",
      path: "main.go",
    });
  });

  it("parses an unchanged outcome", () => {
    expect(parseLspFixSummary("biome LSP fix left unchanged src/app.test.ts.")).toEqual({
      server: "biome",
      status: "unchanged",
      path: "src/app.test.ts",
    });
  });

  it("returns null for unrelated text", () => {
    expect(parseLspFixSummary("biome LSP returned overlapping edits; use a narrower kind.")).toBeNull();
  });
});

describe("getLspFixStatusColor", () => {
  it("maps outcomes to colors", () => {
    expect(getLspFixStatusColor("updated")).toBe("success.main");
    expect(getLspFixStatusColor("computed")).toBe("info.main");
    expect(getLspFixStatusColor("unchanged")).toBe("text.secondary");
  });
});

// Fixtures copy the text that the ys agent's lsp extension writes
// (apps/cli/internal/nativeagent/ext/lsp/report.go).
describe("LSP parsers against the agent's result text", () => {
  it("parses a full diagnostics result", () => {
    const text = [
      "biome LSP diagnostics: 2 diagnostic(s) across 2 file(s).",
      "",
      "src/a.ts:1:1: error biome: first",
      "src/a.ts:2:1: warning biome: second",
      "src/b.ts: no diagnostics",
    ].join("\n");

    expect(parseLspDiagnosticsSummary(text)).toEqual({
      servers: ["biome"],
      totalDiagnostics: 2,
      totalFiles: 2,
    });
  });

  it("parses a fix preview that includes the computed text", () => {
    const text = "biome LSP fix computed changes for src/a.ts.\n\nconst a = 1;";

    expect(parseLspFixSummary(text)).toEqual({
      server: "biome",
      status: "computed",
      path: "src/a.ts",
    });
  });
});
