type CodeGraphToolSummary = {
  argumentKeys: readonly string[];
  label: string;
  subject?: string;
};

const CODEGRAPH_TOOL_SUMMARIES: Record<string, CodeGraphToolSummary> = {
  codegraph_search: { label: "search", argumentKeys: ["query"] },
  codegraph_callers: { label: "callers", argumentKeys: ["symbol"] },
  codegraph_callees: { label: "callees", argumentKeys: ["symbol"] },
  codegraph_impact: { label: "impact", argumentKeys: ["symbol"] },
  codegraph_explore: { label: "explore", argumentKeys: ["query"] },
  codegraph_node: { label: "node", argumentKeys: ["symbol"] },
  codegraph_status: { label: "status", argumentKeys: [], subject: "index status" },
  codegraph_files: { label: "files", argumentKeys: ["path"] },
};

/** Describes a CodeGraph call from its arguments. */
export function parseCodeGraphCall(toolName: string, args: Readonly<Record<string, unknown>>) {
  const summary = CODEGRAPH_TOOL_SUMMARIES[toolName];

  return {
    label: summary?.label ?? "tool",
    target: summary ? getCodeGraphTarget(args, summary) : null,
    projectPath: getNonEmptyString(args.projectPath),
    badges: getCodeGraphBadges(toolName, args),
  };
}

function getCodeGraphTarget(argumentsValue: Record<string, unknown>, summary: CodeGraphToolSummary): string | null {
  if (summary.subject) {
    return summary.subject;
  }

  for (const argumentKey of summary.argumentKeys) {
    const argument = getNonEmptyString(argumentsValue[argumentKey]);
    if (argument) {
      return argument;
    }
  }
  return null;
}

function getNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

const CODEGRAPH_SEARCH_KINDS = new Set([
  "function",
  "method",
  "class",
  "interface",
  "type",
  "variable",
  "route",
  "component",
]);
const CODEGRAPH_FILE_FORMATS = new Set(["tree", "flat", "grouped"]);

function getCodeGraphBadges(toolName: string, argumentsValue: Record<string, unknown>): string[] {
  switch (toolName) {
    case "codegraph_search":
      return [
        getAllowedStringBadge("kind", argumentsValue.kind, CODEGRAPH_SEARCH_KINDS),
        getPositiveNumberBadge("limit", argumentsValue.limit),
      ].filter(isNonNull);
    case "codegraph_callers":
    case "codegraph_callees":
      return [getPositiveNumberBadge("limit", argumentsValue.limit)].filter(isNonNull);
    case "codegraph_impact":
      return [getPositiveNumberBadge("depth", argumentsValue.depth)].filter(isNonNull);
    case "codegraph_explore":
      return [getPositiveNumberBadge("maxFiles", argumentsValue.maxFiles)].filter(isNonNull);
    case "codegraph_node":
      return argumentsValue.includeCode === true ? ["includeCode"] : [];
    case "codegraph_files":
      return [
        getAllowedStringBadge("format", argumentsValue.format, CODEGRAPH_FILE_FORMATS),
        getNonEmptyStringBadge("pattern", argumentsValue.pattern),
        getPositiveNumberBadge("maxDepth", argumentsValue.maxDepth),
      ].filter(isNonNull);
    default:
      return [];
  }
}

function getAllowedStringBadge(label: string, value: unknown, allowedValues: Set<string>): string | null {
  return typeof value === "string" && allowedValues.has(value) ? `${label}: ${value}` : null;
}

function getNonEmptyStringBadge(label: string, value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? `${label}: ${value.trim()}` : null;
}

function getPositiveNumberBadge(label: string, value: unknown): string | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? `${label}: ${value}` : null;
}

function isNonNull(value: string | null): value is string {
  return value !== null;
}
