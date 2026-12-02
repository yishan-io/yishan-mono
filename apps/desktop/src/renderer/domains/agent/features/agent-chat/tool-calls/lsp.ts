import type { ToolBadge } from "@renderer/ui/agent/tool-cards/types";

/** LSP diagnostics totals parsed from the tool result header lines. */
export type LspDiagnosticsSummary = {
  servers: string[];
  totalDiagnostics: number;
  totalFiles: number;
};

/**
 * Parses per-server diagnostic totals from lsp_diagnostics result text.
 * Each section header looks like "<server> LSP diagnostics: N diagnostic(s)
 * across M file(s).". Returns null when no header line is found.
 */
export function parseLspDiagnosticsSummary(resultText: string): LspDiagnosticsSummary | null {
  const servers: string[] = [];
  let totalDiagnostics = 0;
  let totalFiles = 0;
  let found = false;

  for (const line of resultText.split("\n")) {
    const match =
      /^(?<server>.+?) LSP diagnostics: (?<diagnostics>\d+) diagnostic\(s\) across (?<files>\d+) file\(s\)\.$/.exec(
        line.trim(),
      );
    if (!match?.groups) {
      continue;
    }
    const server = match.groups.server ?? "";
    const diagnostics = Number.parseInt(match.groups.diagnostics ?? "0", 10);
    const files = Number.parseInt(match.groups.files ?? "0", 10);
    if (!server || !Number.isFinite(diagnostics) || !Number.isFinite(files)) {
      continue;
    }
    servers.push(server);
    totalDiagnostics += diagnostics;
    totalFiles += files;
    found = true;
  }

  return found ? { servers, totalDiagnostics, totalFiles } : null;
}

/** LSP fix outcome parsed from the tool result first line. */
export type LspFixSummary = {
  server: string;
  status: "updated" | "computed" | "unchanged";
  path: string;
};

/**
 * Parses the lsp_fix outcome from result text shaped like
 * "<server> LSP fix updated src/a.ts." (or "computed changes for"/
 * "left unchanged"). Returns null when no match is found.
 */
export function parseLspFixSummary(resultText: string): LspFixSummary | null {
  const firstLine = resultText.split("\n").find((line) => line.trim().length > 0);
  if (!firstLine) {
    return null;
  }

  const match = /^(.+?) LSP fix (updated|computed changes for|left unchanged) (.+)\.$/.exec(firstLine.trim());
  const server = match?.[1];
  const action = match?.[2];
  const path = match?.[3];
  if (!server || !action || !path) {
    return null;
  }

  const status: LspFixSummary["status"] =
    action === "updated" ? "updated" : action === "computed changes for" ? "computed" : "unchanged";
  return { server, status, path };
}

/** Returns the badge color used for lsp_fix outcomes. */
export function getLspFixStatusColor(status: LspFixSummary["status"]): string {
  switch (status) {
    case "updated":
      return "success.main";
    case "computed":
      return "info.main";
    case "unchanged":
      return "text.secondary";
  }
}

/** Describes an lsp_* call from its result. */
export function parseLspCall(toolName: string, resultText: string) {
  return toolName === "lsp_diagnostics"
    ? { operation: "diagnostics" as const, ...buildDiagnosticsSummary(resultText) }
    : { operation: "fix" as const, ...buildFixSummary(resultText) };
}

/**
 * Builds the diagnostics card summary from the parsed result, falling back
 * to a generic label while the result is pending.
 */
function buildDiagnosticsSummary(resultText: string): { label: string; badge: ToolBadge | null } {
  const parsed = parseLspDiagnosticsSummary(resultText);
  if (!parsed) {
    return { label: "diagnostics", badge: null };
  }

  const serverLabel = parsed.servers.length === 1 ? parsed.servers[0] : `${parsed.servers.length} servers`;
  const badge =
    parsed.totalDiagnostics === 0
      ? { label: "no diagnostics", color: "success.main" }
      : {
          label: `${parsed.totalDiagnostics} diagnostic${parsed.totalDiagnostics !== 1 ? "s" : ""} across ${parsed.totalFiles} file${parsed.totalFiles !== 1 ? "s" : ""}`,
          color: "warning.main",
        };
  return { label: `${serverLabel} diagnostics`, badge };
}

/**
 * Builds the fix card summary from the parsed result, falling back to a
 * generic label while the result is pending.
 */
function buildFixSummary(resultText: string): { label: string; badge: ToolBadge | null } {
  const parsed = parseLspFixSummary(resultText);
  if (!parsed) {
    return { label: "fix", badge: null };
  }

  return {
    label: `${parsed.server} fix · ${parsed.path}`,
    badge: { label: parsed.status, color: getLspFixStatusColor(parsed.status) },
  };
}
