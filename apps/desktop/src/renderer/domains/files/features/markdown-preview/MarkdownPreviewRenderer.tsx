import { Box, Typography, useTheme } from "@mui/material";
import { displaySettingsStore } from "@renderer/domains/preferences";
import { editorSettingsStore } from "@renderer/domains/preferences";
import { useCodeTheme } from "@renderer/domains/preferences";
import { MarkdownOutline } from "@renderer/ui/file/MarkdownOutline";
import { MetadataTable } from "@renderer/ui/file/MetadataTable";
import { memo, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { MarkdownPreviewProps } from "./MarkdownPreview";
import { MermaidPortal } from "./MermaidPortal";
import { useMarkdownStyles } from "./markdownStyles";
import { useMarkdownPreviewRendering } from "./useMarkdownPreviewRendering";

const FLOATING_OUTLINE_WIDTH_PX = 280;
const FLOATING_OUTLINE_GAP_PX = 16;
const MARKDOWN_PREVIEW_BASE_FONT_SIZE_BY_MODE = {
  small: 14,
  medium: 16,
  large: 18,
} as const;

/** Renders parsed markdown content, outline controls, find UI, and mermaid portals. */
export const MarkdownPreviewRenderer = memo(function MarkdownPreviewRenderer({
  content,
  filePath,
  worktreePath,
  canEdit = false,
  onContentChange,
}: MarkdownPreviewProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const markdownPreviewFontSize = displaySettingsStore((state) => state.markdownPreviewFontSize);
  const markdownPreviewWidth = displaySettingsStore((state) => state.markdownPreviewWidth);
  const isMarkdownOutlineVisible = displaySettingsStore((state) => state.isMarkdownOutlineVisible);
  const setIsMarkdownOutlineVisible = displaySettingsStore((state) => state.setIsMarkdownOutlineVisible);
  const baseFontSize = MARKDOWN_PREVIEW_BASE_FONT_SIZE_BY_MODE[markdownPreviewFontSize];
  const { palette: codePalette, mode: codeMode } = useCodeTheme();
  const editorFontSize = editorSettingsStore((state) => state.editorFontSize);
  const styles = useMarkdownStyles(theme, baseFontSize, codePalette, editorFontSize, codeMode);
  const {
    metadata,
    body,
    mermaidBlocks,
    outlineData,
    collapsedOutlineIds,
    activeOutlineId,
    handleToggleOutlineCollapse,
    handleSelectOutlineItem,
  } = useMarkdownPreviewRendering({
    content,
    filePath,
    worktreePath,
    canEdit,
    onContentChange,
    container: containerRef.current,
  });

  const floatingOutlineOffsetTop = 8;
  const shouldShowFloatingOutline = isMarkdownOutlineVisible && outlineData.items.length > 0;
  const scrollContainerPaddingRight = useMemo(
    () => (shouldShowFloatingOutline ? `${FLOATING_OUTLINE_WIDTH_PX + FLOATING_OUTLINE_GAP_PX + 24}px` : undefined),
    [shouldShowFloatingOutline],
  );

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
      {!isMarkdownOutlineVisible && outlineData.items.length > 0 ? (
        <Box
          component="button"
          type="button"
          aria-label={t("files.preview.showOutline")}
          onClick={() => setIsMarkdownOutlineVisible(true)}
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
          px: markdownPreviewWidth === "full" ? 3 : 4,
          py: 3,
          pr: scrollContainerPaddingRight,
        }}
      >
        {metadata ? <MetadataTable metadata={metadata} fullWidth={markdownPreviewWidth === "full"} /> : null}
        <Box
          ref={containerRef}
          sx={{
            width: "100%",
            maxWidth: markdownPreviewWidth === "full" ? "none" : 860,
            mx: markdownPreviewWidth === "full" ? 0 : "auto",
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
            items={outlineData.items}
            collapsedIds={collapsedOutlineIds}
            activeId={activeOutlineId}
            onSelect={handleSelectOutlineItem}
            onToggleCollapse={handleToggleOutlineCollapse}
            onHide={() => setIsMarkdownOutlineVisible(false)}
          />
        </Box>
      ) : null}
    </Box>
  );
});
