import { Box, Tab, Tabs } from "@mui/material";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AgentsSettingsView } from "./AgentsSettingsView";
import { McpSettingsView } from "./McpSettingsView";
import { SkillsSettingsView } from "./SkillsSettingsView";
import type { CustomizeFocusItemId } from "./customizeFocus";

type CustomizeSettingsViewProps = {
  focus?: CustomizeFocusItemId;
};

/**
 * Renders the Customize settings tab: a segmented sub-nav over the Skills,
 * Agents and MCP servers panels. The active panel can be deep-linked via the focus query param
 * (e.g. ?tab=customize&focus=skills).
 */
export function CustomizeSettingsView({ focus }: CustomizeSettingsViewProps) {
  const { t } = useTranslation();
  const [panel, setPanel] = useState<CustomizeFocusItemId>(focus ?? "skills");

  useEffect(() => {
    setPanel(focus ?? "skills");
  }, [focus]);

  return (
    <Box data-testid="customize-settings-panel">
      <SettingsSectionHeader title={t("settings.customize.title")} description={t("settings.customize.description")} />
      <Tabs
        value={panel}
        onChange={(_event, value: CustomizeFocusItemId) => {
          setPanel(value);
        }}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 2 }}
      >
        <Tab value="skills" label={t("settings.customize.panels.skills")} />
        <Tab value="agents" label={t("settings.customize.panels.agents")} />
        <Tab value="mcp" label={t("settings.customize.panels.mcp")} />
      </Tabs>
      {panel === "skills" ? <SkillsSettingsView /> : null}
      {panel === "agents" ? <AgentsSettingsView /> : null}
      {panel === "mcp" ? <McpSettingsView /> : null}
    </Box>
  );
}
