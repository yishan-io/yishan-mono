/** The Customize settings panels a settings search result or link can focus. */
export type CustomizeFocusItemId = "extensions" | "skills" | "agents";

export function isCustomizeFocusItemId(value: string | null | undefined): value is CustomizeFocusItemId {
  return value === "extensions" || value === "skills" || value === "agents";
}
