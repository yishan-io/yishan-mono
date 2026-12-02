import { Box, InputAdornment, ListSubheader, Tab, Tabs, TextField } from "@mui/material";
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
  localLabel: string;
  branchesLabel: string;
  worktreesLabel: string;
  remoteLabel: string;
  emptyLocalLabel: string;
  emptyWorktreeLabel: string;
  emptyRemoteLabel: string;
};

const HEADER_HEIGHT = 28;
const MAX_LIST_HEIGHT = 320;
const OVERSCAN = 10;

export function BranchDropdown({
  groups,
  selectedValue,
  onSelect,
  localLabel,
  branchesLabel,
  worktreesLabel,
  remoteLabel,
  emptyLocalLabel,
  emptyWorktreeLabel,
  emptyRemoteLabel,
}: BranchDropdownProps) {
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
    () =>
      buildFlatRows(
        activeSection,
        groups,
        searchQuery,
        branchesLabel,
        worktreesLabel,
        emptyLocalLabel,
        emptyWorktreeLabel,
        emptyRemoteLabel,
      ),
    [
      activeSection,
      branchesLabel,
      emptyLocalLabel,
      emptyRemoteLabel,
      emptyWorktreeLabel,
      groups,
      searchQuery,
      worktreesLabel,
    ],
  );

  const virtualizer = useVirtualizer({
    count: flatRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (flatRows[index]?.type === "header" ? HEADER_HEIGHT : ROW_HEIGHT),
    overscan: OVERSCAN,
  });

  const handleSectionChange = useCallback((_event: unknown, nextValue: "local" | "remote") => {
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
      <Box sx={{ px: 1, pt: 0.5 }}>
        <Tabs
          value={activeSection}
          onChange={handleSectionChange}
          variant="fullWidth"
          sx={{
            minHeight: 24,
            "& .MuiTab-root": { minHeight: 24, py: 0, textTransform: "none", fontSize: 11 },
            "& .MuiTabs-indicator": { transition: "none" },
          }}
        >
          <Tab value="local" label={localLabel} />
          <Tab value="remote" label={remoteLabel} />
        </Tabs>
      </Box>

      <Box sx={{ px: 1, py: 0.5 }}>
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
          sx={{
            "& .MuiOutlinedInput-root": { fontSize: 12, minHeight: 28, borderRadius: 1.5 },
            "& .MuiOutlinedInput-input": { py: 0.25, px: 1 },
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start" sx={{ mr: 0, ml: 0.25 }}>
                  <LuSearch size={13} />
                </InputAdornment>
              ),
            },
          }}
        />
      </Box>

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
                  <ListSubheader
                    disableSticky
                    sx={{ pl: 3, fontSize: 10, lineHeight: 1.4, textTransform: "uppercase", color: "text.disabled" }}
                  >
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
