import type { TFunction } from "i18next";

export type SectionId = "general" | "scripts" | "commands";

export function getSectionItems(t: TFunction, canConfigureScripts = true) {
  return [
    {
      id: "general" as const,
      label: t("project.config.sections.general"),
    },
    ...(canConfigureScripts
      ? [
          {
            id: "scripts" as const,
            label: t("project.config.sections.scripts"),
          },
        ]
      : []),
    {
      id: "commands" as const,
      label: t("project.config.sections.quickCommands"),
    },
  ];
}
