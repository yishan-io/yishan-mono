import { Box, ButtonBase, Tooltip, Typography } from "@mui/material";
import { LuChevronDown, LuChevronRight, LuCornerUpLeft } from "react-icons/lu";
import { useChangesListContext } from "./ChangesListContext";
import type { ChangesSection } from "./changesSection";
import { getRestoreVerb, getTrackAction } from "./changesSections";

type Props = {
  section: ChangesSection;
  isCollapsed: boolean;
  onToggle: () => void;
};

/** Renders the section header row with collapse toggle, label, and stage/revert all action buttons. */
export function ChangesSectionHeader({ section, isCollapsed, onToggle }: Props) {
  const { readOnly, toggleStaged, revert } = useChangesListContext();
  const { verb: trackVerb, Icon: TrackIcon } = getTrackAction(section.id);
  const restoreVerb = getRestoreVerb(section.id);
  const paths = section.files.map((file) => file.path);

  return (
    <Box
      sx={{
        height: 34,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        "&:hover .section-actions, &:focus-within .section-actions": {
          opacity: 1,
          pointerEvents: "auto",
        },
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", minWidth: 0 }}>
        <ButtonBase
          onClick={onToggle}
          aria-label={isCollapsed ? `Expand ${section.label}` : `Collapse ${section.label}`}
          sx={{
            width: 18,
            height: 18,
            mr: 0.75,
            color: "text.secondary",
            borderRadius: 0.5,
          }}
        >
          {isCollapsed ? <LuChevronRight size={12} /> : <LuChevronDown size={12} />}
        </ButtonBase>

        <Typography variant="body2" sx={{ fontSize: 13, fontWeight: 400 }}>
          {section.label}
          <Box component="span" sx={{ ml: 1, color: "text.secondary", fontWeight: 400 }}>
            {section.files.length}
          </Box>
        </Typography>
      </Box>

      {readOnly ? null : (
        <Box
          className="section-actions"
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 0.5,
            color: "text.secondary",
            opacity: 0,
            pointerEvents: "none",
            transition: "opacity 0.15s ease",
          }}
        >
          {restoreVerb ? (
            <Tooltip title={`${restoreVerb} all`} placement="top">
              <ButtonBase
                aria-label={`${restoreVerb} ${section.label}`}
                sx={{ width: 18, height: 18, borderRadius: 0.5 }}
                onClick={() => revert(paths)}
              >
                <LuCornerUpLeft size={12} />
              </ButtonBase>
            </Tooltip>
          ) : null}
          <Tooltip title={`${trackVerb} all`} placement="top">
            <ButtonBase
              aria-label={`${trackVerb} ${section.label}`}
              sx={{ width: 18, height: 18, borderRadius: 0.5 }}
              onClick={() => toggleStaged(section.id, paths)}
            >
              <TrackIcon size={13} />
            </ButtonBase>
          </Tooltip>
        </Box>
      )}
    </Box>
  );
}
