import { Autocomplete, TextField } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { customizeQueries } from "../../queries/customizeQueries";

type AgentToolsEditorProps = {
  tools: string[];
  onChange: (tools: string[]) => void;
};

/**
 * Chip editor for the role's `tools` allowlist. Suggestions are the tools the
 * Yishan agent has; other names are kept, and the role list warns of them.
 * No tools gives the subagent its parent's.
 */
export function AgentToolsEditor({ tools, onChange }: AgentToolsEditorProps) {
  const { t } = useTranslation();
  const { data: known = [] } = useQuery(customizeQueries.roleTools(useQueryScope()));
  const label = t("settings.customize.agents.dialogs.toolsLabel");
  return (
    <Autocomplete
      multiple
      freeSolo
      size="small"
      options={known.map((tool) => tool.name)}
      value={tools}
      onChange={(_event, value) => {
        const next = value
          .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
          .filter((tool) => tool !== "");
        onChange(Array.from(new Set(next)));
      }}
      filterSelectedOptions
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder={t("settings.customize.agents.dialogs.toolsPlaceholder")}
          helperText={t("settings.customize.agents.dialogs.toolsHelp")}
          slotProps={{
            ...params.slotProps,
            htmlInput: {
              ...params.slotProps.htmlInput,
              "aria-label": label,
            },
          }}
        />
      )}
    />
  );
}
