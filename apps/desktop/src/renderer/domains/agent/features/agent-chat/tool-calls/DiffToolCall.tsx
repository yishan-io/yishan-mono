import { Box } from "@mui/material";
import type { FileDiffMetadata } from "@pierre/diffs";
import { FileDiff } from "@pierre/diffs/react";
import { editorPreference, useCodeTheme, useDisplayPreference } from "@renderer/domains/preferences";
import { DiffToolCard } from "@renderer/ui/agent/tool-cards/DiffToolCard";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { getDiffCssVariablesForPalette } from "@renderer/ui/file/diffTheme";
import { useMemo } from "react";
import { buildWriteToolNewFileDiff, extractResultText, getDiffStats, getToolDisplayPath, parseToolDiff } from "./diff";
import type { AgentToolCallCardProps } from "./summary";

/** An edit or write call with its diff in the editor's theme and font size. */
export function DiffToolCall({
  toolCall,
  result,
  workspacePath,
  isError,
  path,
}: AgentToolCallCardProps & { path: string }) {
  const displayPath = getToolDisplayPath(path, workspacePath);
  const patchDiff =
    (typeof result?.details?.patch === "string" ? result.details.patch : "") ||
    (typeof result?.details?.diff === "string" ? result.details.diff : "");
  const writeContent = typeof toolCall.arguments.content === "string" ? toolCall.arguments.content : null;
  const parsedPatchDiff = useMemo(() => parseToolDiff(patchDiff), [patchDiff]);
  const isWrite = toolCall.name === "write";
  const syntheticWriteDiff = useMemo(
    () =>
      !isWrite || isError || patchDiff || writeContent === null
        ? null
        : buildWriteToolNewFileDiff(displayPath, writeContent),
    [displayPath, isWrite, patchDiff, isError, writeContent],
  );
  const diff = parsedPatchDiff ?? syntheticWriteDiff;

  return (
    <DiffToolCard
      path={displayPath}
      isEdit={toolCall.name === "edit"}
      stats={patchDiff ? getDiffStats(patchDiff) : null}
      output={extractResultText(result)}
      isError={isError}
    >
      {diff || patchDiff ? <ToolDiff diff={diff} patch={patchDiff} /> : null}
    </DiffToolCard>
  );
}

/** The changes of one call; the raw patch when it could not be parsed. */
function ToolDiff({ diff, patch }: { diff: FileDiffMetadata | null; patch: string }) {
  const { palette, themeName, mode } = useCodeTheme();
  const { fontSize: editorFontSize } = useDisplayPreference(editorPreference);
  const diffLineHeight = Math.round(editorFontSize * 1.5);
  const rawLines = useMemo(() => {
    const lineCounts = new Map<string, number>();
    return patch.split("\n").map((line) => {
      const occurrence = lineCounts.get(line) ?? 0;
      lineCounts.set(line, occurrence + 1);
      return {
        key: `${line}:${occurrence}`,
        line,
      };
    });
  }, [patch]);
  const diffCssVars = useMemo(() => getDiffCssVariablesForPalette(palette, mode), [palette, mode]);

  return (
    <Box
      sx={{
        borderTop: 1,
        borderColor: "divider",
        maxHeight: 400,
        overflow: "auto",
      }}
    >
      {diff ? (
        <FileDiff
          fileDiff={diff}
          disableWorkerPool
          style={
            {
              "--diffs-font-family": MONO_FONT_FAMILY,
              "--diffs-font-size": `${editorFontSize}px`,
              "--diffs-line-height": `${diffLineHeight}px`,
              ...diffCssVars,
            } as React.CSSProperties
          }
          options={{
            theme: themeName,
            diffStyle: "unified",
            overflow: "scroll",
            disableFileHeader: true,
          }}
        />
      ) : (
        <Box
          component="pre"
          sx={{ fontFamily: MONO_FONT_FAMILY, fontSize: "0.7rem", whiteSpace: "pre", m: 0, p: 1, lineHeight: 1.4 }}
        >
          {rawLines.map(({ key, line }) => {
            const isAdd = line.startsWith("+") && !line.startsWith("+++");
            const isDel = line.startsWith("-") && !line.startsWith("---");
            return (
              <Box
                key={key}
                sx={{
                  bgcolor: isAdd ? "success.dark" : isDel ? "error.dark" : "transparent",
                  opacity: isAdd || isDel ? 0.3 : 1,
                }}
              >
                {line}
              </Box>
            );
          })}
        </Box>
      )}
    </Box>
  );
}
