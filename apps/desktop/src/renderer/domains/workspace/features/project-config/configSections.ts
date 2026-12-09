import type { TFunction } from "i18next";
import type { IconType } from "react-icons";
import { LuScrollText, LuSettings2, LuZap } from "react-icons/lu";

export type SectionId = "general" | "scripts" | "commands";

/** The dialog's sections; a folder project has no workspaces to set up and no commands, so only General. */
export function getSectionItems(t: TFunction, isGit: boolean): { id: SectionId; label: string; icon: IconType }[] {
  const general = { id: "general" as const, label: t("project.config.sections.general"), icon: LuSettings2 };
  if (!isGit) return [general];
  return [
    general,
    { id: "scripts", label: t("project.config.sections.scripts"), icon: LuScrollText },
    { id: "commands", label: t("project.config.sections.quickCommands"), icon: LuZap },
  ];
}
