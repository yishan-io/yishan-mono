import type { TFunction } from "i18next";

export type ProjectConfigSectionId = "general" | "scripts" | "commands";

export function getProjectConfigSectionItems(t: TFunction, canConfigureScripts = true) {
  return [
    {
      id: "general" as const,
      label: t("project.config.sections.general", { defaultValue: "General" }),
    },
    ...(canConfigureScripts
      ? [
          {
            id: "scripts" as const,
            label: t("project.config.sections.scripts", { defaultValue: "Scripts" }),
          },
        ]
      : []),
    {
      id: "commands" as const,
      label: t("project.config.sections.quickCommands", { defaultValue: "Quick commands" }),
    },
  ];
}
