import { Stack, Typography } from "@mui/material";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { LuTrash2 } from "react-icons/lu";
import { SettingsCard } from "./SettingsCard";
import { SettingsControlRow } from "./SettingsControlRow";
import { SettingsRows } from "./SettingsRows";

type Props = {
  entries: string[];
  /** Entries set elsewhere, shown first and not removable here. */
  inherited: string[];
  inheritedLabel: string;
  /** Said beside each own entry, when the list mixes them with inherited ones. */
  entryLabel?: string;
  emptyText: string;
  removeLabel: string;
  onRemove: (entry: string) => void;
};

/** A settings card that lists short texts, such as folders or domains, each with a remove button. */
export function SettingsEntryList({
  entries,
  inherited,
  inheritedLabel,
  entryLabel,
  emptyText,
  removeLabel,
  onRemove,
}: Props) {
  return (
    <SettingsCard>
      {entries.length + inherited.length === 0 ? (
        <EmptyListText>{emptyText}</EmptyListText>
      ) : (
        <SettingsRows>
          {inherited.map((entry) => (
            <SettingsControlRow
              key={`inherited:${entry}`}
              title={entry}
              control={
                <Typography variant="caption" color="textSecondary">
                  {inheritedLabel}
                </Typography>
              }
            />
          ))}
          {entries.map((entry) => (
            <SettingsControlRow
              key={entry}
              title={entry}
              control={
                <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                  {entryLabel ? (
                    <Typography variant="caption" color="textSecondary">
                      {entryLabel}
                    </Typography>
                  ) : null}
                  <TooltipIconButton size="small" label={removeLabel} onClick={() => onRemove(entry)}>
                    <LuTrash2 size={14} />
                  </TooltipIconButton>
                </Stack>
              }
            />
          ))}
        </SettingsRows>
      )}
    </SettingsCard>
  );
}
