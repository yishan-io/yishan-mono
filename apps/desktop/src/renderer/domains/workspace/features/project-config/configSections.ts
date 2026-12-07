import type { TFunction } from "i18next";
import type { IconType } from "react-icons";
import { LuScrollText, LuSettings2, LuZap } from "react-icons/lu";

export type SectionId = "general" | "scripts" | "commands";

export function getSectionItems(t: TFunction): { id: SectionId; label: string; icon: IconType }[] {
  return [
    { id: "general", label: t("project.config.sections.general"), icon: LuSettings2 },
    { id: "scripts", label: t("project.config.sections.scripts"), icon: LuScrollText },
    { id: "commands", label: t("project.config.sections.quickCommands"), icon: LuZap },
  ];
}
