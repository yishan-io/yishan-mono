import { type Preference, toFields } from "@renderer/domains/preferences";

/** Where links open: in a browser tab of the app, or in the OS browser. */
export type LinkTarget = "built-in" | "external";

export const linkPreference: Preference<{ target: LinkTarget }> = {
  key: "link.settings",
  parse: (stored) => ({ target: toFields(stored).target === "external" ? "external" : "built-in" }),
};
