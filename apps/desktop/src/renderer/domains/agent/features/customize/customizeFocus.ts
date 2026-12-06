/** The Customize settings panels a settings search result or link can focus. */
export type CustomizeFocusItemId = "skills" | "agents" | "mcp";

export function isCustomizeFocusItemId(value: string | null | undefined): value is CustomizeFocusItemId {
  return value === "skills" || value === "agents" || value === "mcp";
}
