import { Box, Typography } from "@mui/material";
import { getFileIcon } from "./fileIcons";
import { buildHighlightedPathSegments, splitFilePathForDisplay } from "./filePathDisplay";

type Props = {
  path: string;
  isDirectory: boolean;
  /** Positions in the path that matched the search. */
  highlightedIndexes: number[];
};

/** One file search result: its icon, name and directory, with the matched letters in bold. */
export function FileResult({ path, isDirectory, highlightedIndexes }: Props) {
  const { filename, filenameStart, directory } = splitFilePathForDisplay(path);
  const filenameSegments = buildHighlightedPathSegments(
    filename,
    highlightedIndexes.filter((index) => index >= filenameStart).map((index) => index - filenameStart),
  );
  const directorySegments = buildHighlightedPathSegments(
    directory,
    highlightedIndexes.filter((index) => index < filenameStart),
  );

  return (
    <>
      <Box component="img" src={getFileIcon(path, isDirectory)} alt="" sx={{ width: 16, height: 16, flexShrink: 0 }} />
      <Box sx={{ minWidth: 0, display: "flex", alignItems: "baseline", gap: 0.75 }}>
        <Typography component="span" variant="body2" noWrap sx={{ minWidth: 0 }}>
          {filenameSegments.map((segment, index) => (
            <Box
              // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and have no id
              key={index}
              component="span"
              data-highlighted={segment.highlighted ? "true" : "false"}
              sx={{ fontWeight: segment.highlighted ? 600 : 500 }}
            >
              {segment.text}
            </Box>
          ))}
        </Typography>
        {directory ? (
          <Typography
            component="span"
            variant="caption"
            sx={{ color: "text.secondary", whiteSpace: "nowrap", flexShrink: 0 }}
          >
            {directorySegments.map((segment, index) => (
              <Box
                // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and have no id
                key={index}
                component="span"
                data-highlighted={segment.highlighted ? "true" : "false"}
                sx={{
                  color: segment.highlighted ? "text.primary" : "text.secondary",
                  fontWeight: segment.highlighted ? 600 : 400,
                }}
              >
                {segment.text}
              </Box>
            ))}
          </Typography>
        ) : null}
      </Box>
    </>
  );
}
