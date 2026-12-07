import { Box, InputAdornment, ListSubheader, Stack, TextField, ToggleButton, ToggleButtonGroup } from "@mui/material";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuSearch } from "react-icons/lu";
import { BranchDropdownOption } from "./BranchDropdownOption";
import { type BranchDropdownGroups, ROW_HEIGHT, buildFlatRows } from "./branchDropdownRows";

export type { BranchDropdownGroups };

type BranchDropdownProps = {
  groups: BranchDropdownGroups;
  selectedValue: string;
  onSelect: (value: string) => void;
};

const HEADER_HEIGHT = 28;
const MAX_LIST_HEIGHT = 320;
const OVERSCAN = 10;

export function BranchDropdown({ groups, selectedValue, onSelect }: BranchDropdownProps) {
  const { t } = useTranslation();

  const scrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const inferredInitialSection = useMemo<"local" | "remote">(() => {
    const remoteSet = new Set(groups.remoteBranches);
    return remoteSet.has(selectedValue) ? "remote" : "local";
  }, [groups.remoteBranches, selectedValue]);
  const [activeSection, setActiveSection] = useState<"local" | "remote">(inferredInitialSection);

  const selectedValueSet = useMemo(() => {
    const set = new Set<string>();
    set.add(selectedValue);
    return set;
  }, [selectedValue]);

  const flatRows = useMemo(
    () => buildFlatRows(activeSection, groups, searchQuery, t),
    [activeSection, groups, searchQuery, t],
  );

  const virtualizer = useVirtualizer({
    count: flatRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (flatRows[index]?.type === "header" ? HEADER_HEIGHT : ROW_HEIGHT),
    overscan: OVERSCAN,
  });

  const handleSectionChange = useCallback((nextValue: "local" | "remote") => {
    setActiveSection(nextValue);
    setSearchQuery("");
  }, []);

  const handleSearchChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(event.target.value);
  }, []);

  useEffect(() => {
    void activeSection;
    void searchQuery;
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    virtualizer.scrollToIndex(0, { align: "start" });
  }, [activeSection, searchQuery, virtualizer]);

  useEffect(() => {
    const timer = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(timer);
  }, []);

  return (
    <Box>
      <Stack spacing={1} sx={{ p: 1 }}>
        <ToggleButtonGroup
          size="small"
          fullWidth
          exclusive
          value={activeSection}
          aria-label={t("workspace.branches.kind")}
          // A compact switch above the search field: lower and smaller than a form field.
          sx={{ "& .MuiToggleButton-root": { height: 26, typography: "caption" } }}
          onChange={(_event, nextValue: "local" | "remote" | null) => {
            if (nextValue) handleSectionChange(nextValue);
          }}
        >
          <ToggleButton value="local">{t("workspace.branches.local")}</ToggleButton>
          <ToggleButton value="remote">{t("workspace.branches.remote")}</ToggleButton>
        </ToggleButtonGroup>
        <TextField
          inputRef={searchInputRef}
          fullWidth
          placeholder={t("workspace.branchFilter")}
          value={searchQuery}
          onChange={handleSearchChange}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setSearchQuery("");
            }
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <LuSearch size={14} />
                </InputAdornment>
              ),
            },
            htmlInput: { "aria-label": t("workspace.branchFilter") },
          }}
        />
      </Stack>

      <Box ref={scrollRef} sx={{ overflowY: "auto", overflowX: "hidden", maxHeight: MAX_LIST_HEIGHT }}>
        <div style={{ height: virtualizer.getTotalSize(), width: "100%", position: "relative" }}>
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const row = flatRows[virtualItem.index];
            if (!row) return null;

            if (row.type === "header") {
              return (
                <div
                  key={virtualItem.key}
                  data-index={virtualItem.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${virtualItem.start}px)`,
                  }}
                >
                  <ListSubheader disableSticky sx={{ pl: 3, typography: "overline", color: "text.disabled" }}>
                    {row.label}
                  </ListSubheader>
                </div>
              );
            }

            return (
              <div
                key={virtualItem.key}
                data-index={virtualItem.index}
                ref={virtualizer.measureElement}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${virtualItem.start}px)`,
                }}
              >
                <BranchDropdownOption row={row} selected={selectedValueSet.has(row.value)} onSelect={onSelect} />
              </div>
            );
          })}
        </div>
      </Box>
    </Box>
  );
}
