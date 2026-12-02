import { Box, IconButton, InputBase, Tooltip, Typography } from "@mui/material";
import { type RefObject, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuChevronUp, LuX } from "react-icons/lu";

type Props = {
  query: string;
  /** Number of matches and the current one, counted from 0. Leave out when the count is unknown. */
  matches?: { count: number; index: number };
  inputRef?: RefObject<HTMLInputElement | null>;
  onQueryChange: (query: string) => void;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
};

/** Find controls: Enter goes to the next match, Shift+Enter to the previous one, Escape closes. */
export function FindBar({ query, matches, inputRef, onQueryChange, onNext, onPrevious, onClose }: Props) {
  const { t } = useTranslation();
  const ownInputRef = useRef<HTMLInputElement>(null);
  const resolvedInputRef = inputRef ?? ownInputRef;
  const canStep = matches ? matches.count > 0 : query.trim().length > 0;

  useEffect(() => {
    resolvedInputRef.current?.focus();
    resolvedInputRef.current?.select();
  }, [resolvedInputRef]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.shiftKey) onPrevious();
      else onNext();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  const buttons = [
    { label: t("common.find.previous"), icon: <LuChevronUp size={14} />, onClick: onPrevious, disabled: !canStep },
    { label: t("common.find.next"), icon: <LuChevronDown size={14} />, onClick: onNext, disabled: !canStep },
    { label: t("common.find.close"), icon: <LuX size={14} />, onClick: onClose, disabled: false },
  ];

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        px: 0.5,
        py: 0.5,
        bgcolor: "background.paper",
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
      }}
    >
      <InputBase
        inputRef={resolvedInputRef}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={t("common.find.label")}
        slotProps={{ input: { "aria-label": t("common.find.label") } }}
        sx={{ width: 220, px: 0.75, fontSize: 13, bgcolor: "background.default", borderRadius: 0.5 }}
      />
      {matches && query ? (
        <Typography
          variant="caption"
          noWrap
          sx={{ px: 0.5, userSelect: "none", color: matches.count === 0 ? "error.main" : "text.secondary" }}
        >
          {matches.count === 0
            ? t("common.find.noResults")
            : t("common.find.position", { index: matches.index + 1, count: matches.count })}
        </Typography>
      ) : null}
      {buttons.map(({ label, icon, onClick, disabled }) => (
        <Tooltip key={label} title={label}>
          <span>
            <IconButton aria-label={label} onClick={onClick} disabled={disabled} sx={{ p: 0.375 }}>
              {icon}
            </IconButton>
          </span>
        </Tooltip>
      ))}
    </Box>
  );
}
