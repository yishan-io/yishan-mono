import { getRendererPlatform } from "@renderer/platform/platform";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuGlobe, LuMessageCircle, LuPencil, LuSquareTerminal } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../../shortcuts/shortcutDisplay";
import type { TabBarCreateOption } from "./TabBar";

export type CreateTabOption = {
  option: TabBarCreateOption;
  label: string;
  icon: ReactNode;
  shortcutLabel: string | null;
};

/** The entries of the "new tab" menu, with their translated labels and shortcut hints. */
export function useCreateTabOptions(): CreateTabOption[] {
  const { t } = useTranslation();
  const createMenuLabel = t("tabs.createMenu.label");
  const browserCreateLabel = t("tabs.createMenu.browser");
  const browserTitle =
    browserCreateLabel !== "tabs.createMenu.browser"
      ? browserCreateLabel
      : t("browser.title") !== "browser.title"
        ? t("browser.title")
        : "Browser";
  const platform = getRendererPlatform();
  return [
    {
      option: "agent-chat",
      label: createMenuLabel !== "tabs.createMenu.label" ? t("agentChat.title") : "Agent Chat",
      icon: <LuMessageCircle size={14} />,
      shortcutLabel: getShortcutDisplayLabelById("open-agent-chat", platform),
    },
    {
      option: "whiteboard",
      label: t("tabs.createMenu.whiteboard"),
      icon: <LuPencil size={14} />,
      shortcutLabel: getShortcutDisplayLabelById("open-whiteboard", platform),
    },
    {
      option: "terminal",
      label: t("terminal.title"),
      icon: <LuSquareTerminal size={14} />,
      shortcutLabel: getShortcutDisplayLabelById("open-terminal", platform),
    },
    {
      option: "browser",
      label: browserTitle,
      icon: <LuGlobe size={14} />,
      shortcutLabel: getShortcutDisplayLabelById("open-browser", platform),
    },
  ];
}
