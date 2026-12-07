import type { ReactNode } from "react";
import { LuFolder } from "react-icons/lu";
import { findProjectIconOption } from "./projectIconGlyphs";

export {
  findProjectIconOption,
  PROJECT_ICON_OPTION_GROUPS,
  PROJECT_ICON_OPTIONS,
  type ProjectIconOption,
} from "./projectIconGlyphs";

/** Renders a repo icon, falling back to initial letter or default folder icon. */
export function renderProjectIcon(iconId: string | undefined, size: number): ReactNode {
  const option = findProjectIconOption(iconId);
  if (option) {
    return <option.Icon size={size} />;
  }

  const normalized = iconId?.trim() ?? "";
  if (normalized) {
    return normalized.charAt(0).toUpperCase();
  }

  return <LuFolder size={size} />;
}
