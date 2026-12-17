import { Box, Typography } from "@mui/material";
import type { Tag, TagRef } from "@yishan-io/core/daemon/generated";
import { findTaskTag } from "./taskTagColors";

type Props = {
  tagRefs: TagRef[];
  tagCatalog: Tag[];
  /** How many names show before a "+N". */
  maxVisible: number;
};

/** A task's tags as plain grey words, each after its color dot: no chip, for dense rows such as the task list. */
export function TaskTagLabels({ tagRefs, tagCatalog, maxVisible }: Props) {
  if (tagRefs.length === 0) return null;
  const visible = tagRefs.slice(0, maxVisible);
  const remaining = tagRefs.length - visible.length;

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, flexShrink: 0 }}>
      {visible.map((tag) => {
        const name = tag.name ?? tag.id;
        const entry = tag.id ? tagCatalog.find((item) => item.id === tag.id) : findTaskTag(name, tagCatalog);
        return (
          <Box key={tag.id ?? name} sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, minWidth: 0 }}>
            <Box
              component="span"
              aria-hidden="true"
              data-tag-dot
              sx={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, bgcolor: entry?.color ?? "text.disabled" }}
            />
            <Typography component="span" variant="caption" color="textSecondary" noWrap>
              {name}
            </Typography>
          </Box>
        );
      })}
      {remaining > 0 ? (
        <Typography component="span" variant="caption" color="textDisabled">
          +{remaining}
        </Typography>
      ) : null}
    </Box>
  );
}
