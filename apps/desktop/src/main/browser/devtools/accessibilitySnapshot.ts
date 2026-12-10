/** CDP `Accessibility.AXNode`, the parts read here. */
export type AXNode = {
  nodeId: string;
  ignored?: boolean;
  role?: { value?: unknown };
  name?: { value?: unknown };
  value?: { value?: unknown };
  properties?: { name: string; value?: { value?: unknown } }[];
  parentId?: string;
  childIds?: string[];
  backendDOMNodeId?: number;
};

/** Roles that only group others: shown only when they have a name, otherwise their children take their place. */
const STRUCTURAL_ROLES = new Set(["generic", "none", "presentation", "GenericContainer", "Section", "LineBreak"]);

/** Roles never shown: their text is in the parent's `StaticText`. */
const HIDDEN_ROLES = new Set(["InlineTextBox", "ListMarker"]);

/** Roles an agent may act on; they carry a `[ref=N]` (the DOM backend node id). */
const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "textbox",
  "searchbox",
  "checkbox",
  "radio",
  "combobox",
  "listbox",
  "option",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "tab",
  "switch",
  "slider",
  "spinbutton",
  "treeitem",
]);

/** Boolean states shown as `[name]` when true. */
const FLAG_STATES = ["focused", "disabled", "selected", "required", "readonly", "modal"];
const MAX_NAME_LENGTH = 120;
const TRUNCATED_MARK = "… (snapshot truncated)";

export type SnapshotText = { text: string; truncated: boolean };

/** What a node knows about the shown nodes above it. */
type Context = {
  /** The nearest shown ancestor's name: text already in it is not repeated. */
  name: string;
  /** Inside a named control, whose name already holds its content: only controls are shown. */
  inControl: boolean;
};

/**
 * The accessibility tree as indented lines, `- role "name" [state] [ref=N]`,
 * starting at `rootBackendNodeId` when given (else the tree's root). Ignored
 * and unnamed structural nodes are left out and their children move up; so
 * is what only repeats a name above it (a named button's text and parts).
 * Stops at `maxLength` characters.
 */
export function renderAccessibilityTree(
  nodes: readonly AXNode[],
  maxLength: number,
  rootBackendNodeId?: number,
): SnapshotText | undefined {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const root =
    rootBackendNodeId === undefined
      ? (nodes.find((node) => !node.parentId || !byId.has(node.parentId)) ?? nodes[0])
      : nodes.find((node) => node.backendDOMNodeId === rootBackendNodeId);
  if (!root) return undefined;

  const lines: string[] = [];
  let length = 0;
  let truncated = false;
  const visit = (node: AXNode, depth: number, context: Context): void => {
    if (truncated) return;
    const line = lineOf(node, context);
    const childDepth = line === undefined ? depth : depth + 1;
    if (line !== undefined) {
      const indented = `${"  ".repeat(depth)}${line}`;
      if (length + indented.length + 1 > maxLength) {
        truncated = true;
        return;
      }
      lines.push(indented);
      length += indented.length + 1;
    }
    const childContext = line === undefined ? context : contextBelow(node, context);
    for (const childId of node.childIds ?? []) {
      const child = byId.get(childId);
      if (child) visit(child, childDepth, childContext);
    }
  };

  visit(root, 0, { name: "", inControl: false });
  if (truncated) lines.push(TRUNCATED_MARK);
  return { text: lines.join("\n"), truncated };
}

/** The context of a shown node's children. */
function contextBelow(node: AXNode, context: Context): Context {
  const name = textOf(node.name);
  const isNamedControl = INTERACTIVE_ROLES.has(textOf(node.role)) && name !== "";
  return { name: name || context.name, inControl: context.inControl || isNamedControl };
}

/** The node's line, or undefined when the node is not shown (its children still are). */
function lineOf(node: AXNode, context: Context): string | undefined {
  const role = textOf(node.role);
  if (node.ignored || HIDDEN_ROLES.has(role)) return undefined;
  if (context.inControl && !INTERACTIVE_ROLES.has(role)) return undefined;
  const name = textOf(node.name);
  if (role === "StaticText") {
    // A heading or link already shows its text as its name.
    return name && !context.name.includes(name) ? `- text ${quote(name)}` : undefined;
  }

  if (STRUCTURAL_ROLES.has(role) && !name) return undefined;
  const parts = [`- ${role || "unknown"}`];
  if (name) parts.push(quote(name));
  const value = textOf(node.value);
  if (value && value !== name) parts.push(`value=${quote(value)}`);
  parts.push(...statesOf(node));
  if (INTERACTIVE_ROLES.has(role) && node.backendDOMNodeId !== undefined) parts.push(`[ref=${node.backendDOMNodeId}]`);
  return parts.join(" ");
}

function statesOf(node: AXNode): string[] {
  const states: string[] = [];
  for (const property of node.properties ?? []) {
    const value = property.value?.value;
    if (FLAG_STATES.includes(property.name) && value === true) states.push(`[${property.name}]`);
    else if ((property.name === "checked" || property.name === "pressed") && value !== "false" && value !== false)
      states.push(value === "mixed" ? `[${property.name}=mixed]` : `[${property.name}]`);
    else if (property.name === "expanded") states.push(value === true ? "[expanded]" : "[collapsed]");
    else if (property.name === "level" && typeof value === "number") states.push(`[level=${value}]`);
    else if (property.name === "invalid" && value !== "false" && value !== false) states.push("[invalid]");
  }
  return states;
}

function textOf(property: { value?: unknown } | undefined): string {
  const value = property?.value;
  if (typeof value === "string") return value.replace(/\s+/g, " ").trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function quote(text: string): string {
  const clipped = text.length > MAX_NAME_LENGTH ? `${text.slice(0, MAX_NAME_LENGTH)}…` : text;
  return JSON.stringify(clipped);
}
