import { Box, Button, Typography } from "@mui/material";
import { SuggestionMenu } from "@renderer/ui/agent/SuggestionMenu";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { RichComposerSlashCommand } from "./richComposerTypes";

const SLASH_COMMAND_MENU_WIDTH_PX = 620;
const SLASH_COMMAND_MENU_MAX_HEIGHT_PX = 280;

type RichComposerSlashCommandMenuProps = {
  anchorEl: HTMLElement | null;
  open: boolean;
  commands: RichComposerSlashCommand[];
  selectedCommandId?: string;
  onClose: () => void;
  onSelect: (command: RichComposerSlashCommand) => void;
};

/** Dropdown menu for slash command suggestions in the rich composer. */
export function RichComposerSlashCommandMenu({
  anchorEl,
  open,
  commands,
  selectedCommandId,
  onClose,
  onSelect,
}: RichComposerSlashCommandMenuProps) {
  const { t } = useTranslation();
  const selectedCommandRef = useRef<HTMLButtonElement | null>(null);

  return (
    <SuggestionMenu
      anchorEl={anchorEl}
      open={open}
      widthPx={SLASH_COMMAND_MENU_WIDTH_PX}
      maxHeightPx={SLASH_COMMAND_MENU_MAX_HEIGHT_PX}
      selectedItemRef={selectedCommandRef}
      selectedItemKey={selectedCommandId}
      onClose={onClose}
    >
      {commands.length === 0 ? (
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
            display: "block",
            px: 1,
            py: 0.75,
          }}
        >
          {t("agentChat.composer.noCommands")}
        </Typography>
      ) : (
        (["skill", "agent"] as const).map((category) => {
          const categoryCommands = commands.filter((command) => command.category === category);
          if (categoryCommands.length === 0) {
            return null;
          }

          return (
            <Box key={category} sx={{ py: 0.25 }}>
              <Typography
                variant="caption"
                sx={{
                  color: "text.secondary",
                  px: 1,
                  py: 0.5,
                  display: "block",
                  textTransform: "uppercase",
                  letterSpacing: 0.5,
                }}
              >
                {category === "skill" ? t("agentChat.composer.skills") : t("agentChat.composer.agents")}
              </Typography>
              {categoryCommands.map((command) => {
                const isSelected = command.id === selectedCommandId;

                return (
                  <Button
                    key={command.id}
                    ref={isSelected ? selectedCommandRef : undefined}
                    fullWidth
                    size="small"
                    aria-label={command.title}
                    aria-selected={isSelected}
                    onMouseDown={(event) => {
                      event.preventDefault();
                    }}
                    onClick={() => {
                      onSelect(command);
                    }}
                    sx={{
                      justifyContent: "flex-start",
                      px: 1,
                      py: 0.75,

                      color: isSelected ? "primary.main" : "text.primary",
                      bgcolor: isSelected ? "action.selected" : "transparent",
                      "&:hover": {
                        bgcolor: "action.hover",
                      },
                    }}
                  >
                    <Box sx={{ width: "100%", minWidth: 0, display: "flex", alignItems: "center", gap: 1.5 }}>
                      <Typography variant="body2" sx={{ flex: "0 1 auto", minWidth: 0 }}>
                        {command.title}
                      </Typography>
                      <Typography
                        variant="caption"
                        noWrap
                        sx={{
                          color: "text.disabled",
                          minWidth: 0,
                          flex: 1,
                          textAlign: "left",
                        }}
                      >
                        {command.description ?? ""}
                      </Typography>
                    </Box>
                  </Button>
                );
              })}
            </Box>
          );
        })
      )}
    </SuggestionMenu>
  );
}
