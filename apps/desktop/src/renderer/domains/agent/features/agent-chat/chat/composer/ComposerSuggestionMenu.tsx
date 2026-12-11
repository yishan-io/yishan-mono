import { Button, Typography } from "@mui/material";
import { SuggestionMenu } from "@renderer/ui/agent/SuggestionMenu";
import { FileResult } from "@renderer/ui/file/FileResult";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { Suggestion, useSuggestions } from "./useSuggestions";

const COMMANDS_WIDTH_PX = 620;
const FILES_WIDTH_PX = 480;
const MAX_HEIGHT_PX = 280;

const CATEGORY_LABEL_KEYS = {
  skill: "agentChat.composer.skills",
  agent: "agentChat.composer.agents",
  command: "agentChat.composer.commands",
  subagent: "agentChat.composer.subagents",
} as const;

type ComposerSuggestionMenuProps = {
  anchorEl: HTMLElement | null;
  menu: ReturnType<typeof useSuggestions>;
};

/** The dropdown with the slash commands or files suggested for the token under the caret. */
export function ComposerSuggestionMenu({ anchorEl, menu }: ComposerSuggestionMenuProps) {
  const { t } = useTranslation();
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  const { token, suggestions, selectedIndex, mentions } = menu;
  const selected = suggestions[selectedIndex];
  const emptyText =
    token?.trigger === "/"
      ? t("agentChat.composer.noCommands")
      : mentions.isSearching
        ? t("agentChat.composer.searchingFiles")
        : mentions.hasError
          ? t("agentChat.composer.searchFailed")
          : t("agentChat.composer.noFiles");

  return (
    <SuggestionMenu
      anchorEl={anchorEl}
      open={token !== null}
      widthPx={token?.trigger === "/" ? COMMANDS_WIDTH_PX : FILES_WIDTH_PX}
      maxHeightPx={MAX_HEIGHT_PX}
      selectedItemRef={selectedRef}
      selectedItemKey={selected && getKey(selected)}
      onClose={menu.close}
    >
      {suggestions.length === 0 ? (
        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", px: 1, py: 0.75 }}>
          {emptyText}
        </Typography>
      ) : null}
      {suggestions.flatMap((suggestion, index) => {
        const category = getCategory(suggestion);
        const isSelected = index === selectedIndex;
        const row = (
          <Button
            key={getKey(suggestion)}
            ref={isSelected ? selectedRef : undefined}
            fullWidth
            size="small"
            aria-label={"path" in suggestion ? suggestion.path : suggestion.title}
            aria-selected={isSelected}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => menu.select(suggestion)}
            sx={{
              justifyContent: "flex-start",
              gap: 1.5,
              px: 1,
              py: category ? 0.75 : 0.5,
              color: isSelected ? "primary.main" : "text.primary",
              bgcolor: isSelected ? "action.selected" : "transparent",
              "&:hover": { bgcolor: "action.hover" },
            }}
          >
            <SuggestionContent suggestion={suggestion} />
          </Button>
        );
        const previous = suggestions[index - 1];
        if (!category || (previous && getCategory(previous) === category)) return [row];
        return [
          <Typography
            key={category}
            variant="overline"
            sx={{ color: "text.secondary", px: 1, py: 0.5, display: "block" }}
          >
            {t(CATEGORY_LABEL_KEYS[category])}
          </Typography>,
          row,
        ];
      })}
    </SuggestionMenu>
  );
}

function SuggestionContent({ suggestion }: { suggestion: Suggestion }) {
  if ("path" in suggestion) {
    return (
      <FileResult
        path={suggestion.path}
        isDirectory={suggestion.isDirectory ?? suggestion.path.endsWith("/")}
        highlightedIndexes={suggestion.highlightedPathIndexes}
      />
    );
  }

  return (
    <>
      <Typography variant="body2" noWrap sx={{ flex: "0 0 auto", maxWidth: "45%" }}>
        {suggestion.title}
      </Typography>
      {suggestion.argumentHint ? (
        <Typography
          variant="caption"
          noWrap
          title={suggestion.argumentHint}
          sx={{ color: "text.secondary", flex: "0 1 auto", minWidth: 0, maxWidth: "30%" }}
        >
          {suggestion.argumentHint}
        </Typography>
      ) : null}
      <Typography variant="caption" noWrap sx={{ color: "text.disabled", minWidth: 0, flex: 1, textAlign: "left" }}>
        {suggestion.description ?? ""}
      </Typography>
    </>
  );
}

function getKey(suggestion: Suggestion): string {
  return "path" in suggestion ? suggestion.path : suggestion.id;
}

function getCategory(suggestion: Suggestion) {
  return "path" in suggestion ? null : suggestion.category;
}
