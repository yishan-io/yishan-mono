import { Autocomplete, TextField } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { customizeQueries } from "../../queries/customizeQueries";

const PI_BUILTIN_TOOLS = ["read", "bash", "edit", "write", "grep", "find", "ls"];

type AgentToolsEditorProps = {
  tools: string[];
  onChange: (tools: string[]) => void;
};

/**
 * Chip editor for the agent's `tools` frontmatter list, split out of the
 * markdown body. Free-form: suggestions come from the known tool set, but any
 * name is accepted because extensions register tools beyond it.
 */
export function AgentToolsEditor({ tools, onChange }: AgentToolsEditorProps) {
  const { t } = useTranslation();
  const { data: extensionTools = [] } = useQuery(customizeQueries.tools(useQueryScope()));
  const options = Array.from(new Set([...extensionTools, ...PI_BUILTIN_TOOLS]));
  const label = t("settings.customize.agents.dialogs.toolsLabel");
  return (
    <Autocomplete
      multiple
      freeSolo
      size="small"
      options={options}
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
