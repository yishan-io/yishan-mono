import { Checkbox, List, ListItemButton, ListItemIcon, ListItemText, Radio } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { AgentPendingUiOption } from "../../../chat/types";

type Props = {
  options: AgentPendingUiOption[];
  /** Shows which options are picked; without it a pick answers at once. */
  mark?: "checkbox" | "radio";
  isPicked: (option: AgentPendingUiOption) => boolean;
  onPick: (option: AgentPendingUiOption) => void;
  /** Offers to answer with own text instead. */
  onCustomResponse?: () => void;
};

/** The options of a question. */
export function OptionList({ options, mark, isPicked, onPick, onCustomResponse }: Props) {
  const { t } = useTranslation();
  const Mark = mark === "radio" ? Radio : Checkbox;

  return (
    <List disablePadding sx={{ border: 1, borderColor: "divider", borderRadius: 1, overflow: "hidden", width: "100%" }}>
      {options.map((option) => (
        <ListItemButton
          key={option.value}
          onClick={() => onPick(option)}
          divider
          sx={{ width: "100%", alignItems: "flex-start", px: 1.5 }}
        >
          {mark ? (
            <ListItemIcon sx={{ minWidth: 36 }}>
              <Mark edge="start" checked={isPicked(option)} tabIndex={-1} disableRipple />
            </ListItemIcon>
          ) : null}
          <ListItemText
            primary={option.label}
            secondary={option.description?.trim() ? option.description : undefined}
            slotProps={{
              primary: { variant: "body2" },
              secondary: { variant: "caption", color: "text.secondary" },
            }}
            sx={{ my: 0 }}
          />
        </ListItemButton>
      ))}
      {onCustomResponse ? (
        <ListItemButton onClick={onCustomResponse} sx={{ width: "100%", alignItems: "flex-start", px: 1.5 }}>
          <ListItemText
            primary={t("agentChat.askUser.prompt.customResponse")}
            slotProps={{ primary: { variant: "body2" } }}
            sx={{ my: 0 }}
          />
        </ListItemButton>
      ) : null}
    </List>
  );
}
