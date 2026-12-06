import { Box, InputAdornment, MenuItem, MenuList, Paper, Popper, TextField, Typography } from "@mui/material";
import { FaviconIcon } from "@renderer/ui/browser/FaviconIcon";
import type { BrowserHistoryGroup } from "@shared/contracts/desktopBridge/browser";
import { type KeyboardEvent, type Ref, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuLock, LuLockOpen } from "react-icons/lu";
import { normalizeUrl } from "./normalizeUrl";

/** Keeps the history list up long enough for a click on it to land. */
const BLUR_DELAY_MS = 150;

type Props = {
  /** Address of the page shown. */
  url: string;
  pageTitle: string;
  historyGroups: BrowserHistoryGroup[];
  /** Called with a normalized address, or with "" when the field was cleared. */
  onNavigate: (url: string) => void;
  inputRef?: Ref<HTMLInputElement>;
};

function getRestingText(text: string, pageTitle: string): string {
  const normalized = text.trim() ? normalizeUrl(text) : "";
  if (!normalized || !pageTitle) return normalized;
  try {
    return `${pageTitle} — ${new URL(normalized).host}`;
  } catch {
    return normalized;
  }
}

/** The browser's address input, with matching history below it while it is focused. */
export function AddressField({ url, pageTitle, historyGroups, onNavigate, inputRef }: Props) {
  const { t } = useTranslation();
  const fieldRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [shownUrl, setShownUrl] = useState(url);
  if (shownUrl !== url) {
    setShownUrl(url);
    if (!isFocused) setDraft(null);
  }

  const text = draft ?? url;
  const scheme = normalizeUrl(text).split(":")[0];
  const query = text.trim().toLowerCase();
  const sections = historyGroups
    .map((group) => ({
      ...group,
      entries: group.entries
        .filter((entry) => entry.url.toLowerCase().includes(query) || entry.title.toLowerCase().includes(query))
        .reverse(),
    }))
    .filter((group) => group.entries.length > 0);
  const matches = sections.flatMap((group) => group.entries);

  const navigate = (nextText: string) => {
    setDraft(null);
    setIsFocused(false);
    fieldRef.current?.querySelector("input")?.blur();
    onNavigate(nextText.trim() ? normalizeUrl(nextText) : "");
  };
  const handleKeyDown = (event: KeyboardEvent) => {
    if (matches.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlightIndex((index) =>
        index < 0 && step < 0 ? matches.length - 1 : (index + step + matches.length) % matches.length,
      );
    }
  };

  return (
    <Box
      component="form"
      onSubmit={(event) => {
        event.preventDefault();
        navigate(matches[highlightIndex]?.url ?? text);
      }}
      sx={{ flex: 1, minWidth: 0 }}
    >
      <TextField
        ref={fieldRef}
        inputRef={inputRef}
        value={isFocused ? text : getRestingText(text, pageTitle)}
        onChange={(event) => {
          setDraft(event.target.value);
          setHighlightIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        onFocus={(event) => {
          const input = event.target;
          setIsFocused(true);
          setHighlightIndex(-1);
          requestAnimationFrame(() => input.select());
        }}
        onBlur={() => setTimeout(() => setIsFocused(false), BLUR_DELAY_MS)}
        placeholder={t("common.browser.addressPlaceholder")}
        fullWidth
        sx={{
          "& .MuiInputBase-input": { py: 0.75, fontSize: 13, color: isFocused ? "text.primary" : "text.secondary" },
        }}
        slotProps={{
          htmlInput: { "aria-label": t("common.browser.address") },
          input: {
            startAdornment: (
              <InputAdornment position="start" sx={{ mr: 0.5, ml: -0.25 }}>
                {scheme === "https" ? (
                  <Box component="span" sx={{ display: "inline-flex", color: "success.main" }}>
                    <LuLock size={12} />
                  </Box>
                ) : scheme === "http" ? (
                  <Box component="span" sx={{ display: "inline-flex", color: "warning.main" }}>
                    <LuLockOpen size={12} />
                  </Box>
                ) : null}
              </InputAdornment>
            ),
          },
        }}
      />
      <Popper
        open={isFocused && matches.length > 0}
        anchorEl={fieldRef.current}
        placement="bottom-start"
        style={{ zIndex: 1300 }}
      >
        <Paper
          sx={{
            mt: 0.5,
            maxHeight: 320,
            overflowY: "auto",
            width: fieldRef.current?.offsetWidth ?? 300,
            maxWidth: "calc(100vw - 24px)",
          }}
        >
          <MenuList dense>
            {sections.map((group) => [
              <MenuItem
                key={`header-${group.host}`}
                disabled
                sx={{
                  opacity: 1,
                  gap: 1.5,
                  fontWeight: 600,
                  fontSize: 11,
                  textTransform: "uppercase",
                  letterSpacing: 0.5,
                  minHeight: 28,
                }}
              >
                <FaviconIcon url={group.faviconUrl} size={14} />
                {group.host}
              </MenuItem>,
              ...group.entries.map((entry) => {
                const index = matches.indexOf(entry);
                return (
                  <MenuItem
                    key={entry.url}
                    selected={index === highlightIndex}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      navigate(entry.url);
                    }}
                    onMouseEnter={() => setHighlightIndex(index)}
                    sx={{ pl: 5, py: 0.5 }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography noWrap sx={{ fontSize: 13 }}>
                        {entry.title}
                      </Typography>
                      <Typography noWrap sx={{ fontSize: 11, color: "text.disabled" }}>
                        {entry.url}
                      </Typography>
                    </Box>
                  </MenuItem>
                );
              }),
            ])}
          </MenuList>
        </Paper>
      </Popper>
    </Box>
  );
}
