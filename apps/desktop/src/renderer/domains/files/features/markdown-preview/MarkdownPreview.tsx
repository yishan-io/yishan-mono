import { Box, Typography, useTheme } from "@mui/material";
import { useTabs } from "@renderer/app/contracts/tabs";
import { editorPreference, updatePreference, useCodeTheme, useDisplayPreference } from "@renderer/domains/preferences";
import { MarkdownOutline } from "@renderer/ui/file/MarkdownOutline";
import { MetadataTable } from "@renderer/ui/file/MetadataTable";
import { memo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { markdownPreference } from "../../queries/markdownPreference";
import { MermaidPortal } from "./MermaidPortal";
import { useMarkdownStyles } from "./markdownStyles";
import { openMarkdownLink } from "./openMarkdownLink";
import { useMarkdownPreview } from "./useMarkdownPreview";

const FLOATING_OUTLINE_WIDTH_PX = 280;
const FLOATING_OUTLINE_GAP_PX = 16;
const MARKDOWN_PREVIEW_BASE_FONT_SIZE_BY_MODE = {
  small: 14,
  medium: 16,
  large: 18,
} as const;

/** A markdown document with its metadata, outline and diagrams. */
export const MarkdownPreview = memo(function MarkdownPreview({ content }: { content: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const tabs = useTabs();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { fontSize, width, isOutlineVisible } = useDisplayPreference(markdownPreference);
  const setOutlineVisible = (visible: boolean) =>
    void updatePreference(markdownPreference, { isOutlineVisible: visible });
  const baseFontSize = MARKDOWN_PREVIEW_BASE_FONT_SIZE_BY_MODE[fontSize];
  const { palette: codePalette, mode: codeMode } = useCodeTheme();
  const { fontSize: editorFontSize } = useDisplayPreference(editorPreference);
  const styles = useMarkdownStyles(theme, baseFontSize, codePalette, editorFontSize, codeMode);
  const { metadata, body, mermaidBlocks, outline } = useMarkdownPreview(content, containerRef);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const toggleCollapsed = (id: string) =>
    setCollapsedIds((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const selectHeading = (id: string) => {
    setSelectedId(id);
    outline.entries.find((entry) => entry.id === id)?.element.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const floatingOutlineOffsetTop = 8;
  const shouldShowFloatingOutline = isOutlineVisible && outline.items.length > 0;

  if (!body.trim() && !metadata) {
    return (
      <Box
        sx={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
        }}
      >
        <Typography variant="body2" color="textSecondary">
          {t("files.preview.empty")}
        </Typography>
      </Box>
    );
  }

  return (
    <Box
      data-testid="markdown-preview-root"
      sx={{ flex: 1, minHeight: 0, position: "relative", bgcolor: "background.default" }}
    >
      {!isOutlineVisible && outline.items.length > 0 ? (
        <Box
          component="button"
          type="button"
          aria-label={t("files.preview.showOutline")}
          onClick={() => setOutlineVisible(true)}
          sx={{
            position: "absolute",
            top: 8,
            right: 8,
            zIndex: 9,
            border: 1,
            borderColor: "divider",
            borderRadius: 1,
            bgcolor: "background.paper",
            color: "text.secondary",
            px: 1,
            py: 0.5,
            cursor: "pointer",
          }}
        >
          {t("files.preview.outline")}
        </Box>
      ) : null}
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          overflow: "auto",
          px: width === "full" ? 3 : 4,
          py: 3,
          pr: shouldShowFloatingOutline ? `${FLOATING_OUTLINE_WIDTH_PX + FLOATING_OUTLINE_GAP_PX + 24}px` : undefined,
        }}
      >
        {metadata ? <MetadataTable metadata={metadata} fullWidth={width === "full"} /> : null}
        <Box
          ref={containerRef}
          onClick={(event) => {
            const href = event.target instanceof Element ? event.target.closest("a")?.getAttribute("href") : null;
            if (!href) return;
            event.preventDefault();
            void openMarkdownLink(href, event.metaKey || event.ctrlKey ? tabs : undefined);
          }}
          sx={{
            width: "100%",
            maxWidth: width === "full" ? "none" : 860,
            mx: width === "full" ? 0 : "auto",
            ...styles.container,
          }}
        />
        {mermaidBlocks.map((block) => (
          <MermaidPortal key={block.id} targetId={block.id} code={block.code} containerRef={containerRef} />
        ))}
      </Box>
      {shouldShowFloatingOutline ? (
        <Box
          sx={{
            position: "absolute",
            top: floatingOutlineOffsetTop,
            right: 8,
            zIndex: 8,
            width: `min(${FLOATING_OUTLINE_WIDTH_PX}px, calc(100% - 16px))`,
            maxHeight: `calc(100% - ${floatingOutlineOffsetTop + 8}px)`,
          }}
        >
          <MarkdownOutline
            items={outline.items}
            collapsedIds={collapsedIds}
            activeId={selectedId ?? outline.entries[0]?.id ?? null}
            onSelect={selectHeading}
            onToggleCollapse={toggleCollapsed}
            onHide={() => setOutlineVisible(false)}
          />
        </Box>
      ) : null}
    </Box>
  );
});
