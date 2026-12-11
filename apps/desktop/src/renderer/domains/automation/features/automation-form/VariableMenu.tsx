import { Button, ListItemText, Menu, MenuItem } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuBraces } from "react-icons/lu";
import { useTriggerTypesQuery } from "../../hooks/useAutomations";

type Props = {
  /** The trigger whose event variables are offered. */
  trigger: { source: string; type: string };
  disabled: boolean;
  /** Inserts the variable, as `{{event.name}}`. */
  onInsert: (variable: string) => void;
};

/** A menu of the event variables a prompt can use with the trigger; hidden when the trigger has none. */
export function VariableMenu({ trigger, disabled, onInsert }: Props) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const types = useTriggerTypesQuery().data ?? [];
  const variables =
    (types.find((type) => type.type === trigger.type) ?? types.find((type) => type.source === trigger.source))
      ?.variables ?? [];
  if (variables.length === 0) return null;

  return (
    <>
      <Button
        size="small"
        startIcon={<LuBraces size={14} />}
        disabled={disabled}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        {t("automation.form.insertVariable")}
      </Button>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        {variables.map((variable) => (
          <MenuItem
            key={variable.name}
            onClick={() => {
              setAnchor(null);
              onInsert(`{{${variable.name}}}`);
            }}
          >
            <ListItemText primary={`{{${variable.name}}}`} secondary={variable.description} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
