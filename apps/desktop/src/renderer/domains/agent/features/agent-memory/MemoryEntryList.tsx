import { Alert, Box, Stack, Typography } from "@mui/material";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import type { MemoryEntryView } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { LuPin } from "react-icons/lu";

type Props = {
  entries: MemoryEntryView[] | undefined;
  error: unknown;
  /** True when a search narrows the list, so an empty list says nothing matched. */
  searching: boolean;
  onOpen: (entry: MemoryEntryView) => void;
};

/** The entries of one memory scope; a row opens the entry. */
export function MemoryEntryList({ entries, error, searching, onOpen }: Props) {
  const { t } = useTranslation();
  if (error) {
    return <Alert severity="error">{getErrorMessage(error)}</Alert>;
  }

  if (entries && entries.length === 0) {
    return (
      <EmptyListText>
        {t(searching ? "settings.memory.entries.noMatches" : "settings.memory.entries.empty")}
      </EmptyListText>
    );
  }

  return (
    <Box>
      {(entries ?? []).map((entry) => (
        <Box
          key={entry.slug}
          component="button"
          type="button"
          onClick={() => onOpen(entry)}
          sx={{
            display: "block",
            width: "100%",
            textAlign: "left",
            py: 1,
            border: 0,
            borderBottom: 1,
            borderColor: "divider",
            bgcolor: "transparent",
            color: "inherit",
            cursor: "pointer",
            opacity: entry.status === "active" ? 1 : 0.55,
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <Stack sx={{ alignItems: "center" }} direction="row" spacing={1}>
            {entry.pinned ? <LuPin size={12} aria-label={t("settings.memory.entries.pinned")} /> : null}
            <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
              {entry.title}
            </Typography>
            {entry.status !== "active" ? (
              <StatusBadge tone="neutral" label={t("settings.memory.entries.superseded")} />
            ) : null}
            <Typography variant="caption" color="textSecondary" sx={{ flexShrink: 0 }}>
              {t(`settings.memory.entries.types.${entry.type}`, entry.type)} · {entry.updated}
            </Typography>
          </Stack>
          {entry.source ? (
            <Typography variant="caption" color="textSecondary" noWrap component="div">
              {entry.source}
            </Typography>
          ) : null}
        </Box>
      ))}
    </Box>
  );
}
