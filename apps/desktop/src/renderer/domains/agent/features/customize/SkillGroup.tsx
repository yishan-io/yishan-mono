import { Box, ButtonBase, CircularProgress, Divider, Paper, Typography } from "@mui/material";
import { OriginBadge } from "@renderer/ui/agent/OriginBadge";
import { SettingsRowMenu, type SettingsRowMenuItem } from "@renderer/ui/settings/SettingsRowMenu";
import type { SkillInfo } from "@shared/contracts/generated/daemon";
import { Fragment, type ReactNode } from "react";

type Props = {
  title: string;
  skills: readonly SkillInfo[];
  /** Shown at the end of the group's heading, such as "Update all". */
  action?: ReactNode;
  isBusy: (skill: SkillInfo) => boolean;
  /** The row's "⋯" menu; none when empty. */
  menuItems: (skill: SkillInfo) => SettingsRowMenuItem[];
  onOpen: (skill: SkillInfo) => void;
};

/** One source of skills: a heading with the count, then a card of rows that open the skill's details. */
export function SkillGroup({ title, skills, action, isBusy, menuItems, onOpen }: Props) {
  return (
    <Box component="section" aria-label={title}>
      <Box sx={{ display: "flex", alignItems: "center", minHeight: 28, px: 0.5, mb: 0.75 }}>
        <Typography
          variant="caption"
          sx={{
            flex: 1,
            color: "text.secondary",
            fontWeight: 600,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          {title} · {skills.length}
        </Typography>
        {action}
      </Box>
      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: "hidden" }}>
        {skills.map((skill, index) => (
          <Fragment key={skill.name}>
            {index > 0 ? <Divider /> : null}
            <Box data-testid={`skill-row-${skill.name}`} sx={{ display: "flex", alignItems: "center", pr: 1 }}>
              <ButtonBase
                onClick={() => onOpen(skill)}
                sx={{
                  flex: 1,
                  minWidth: 0,
                  display: "block",
                  textAlign: "left",
                  px: 2,
                  py: 1.25,
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                    {skill.name}
                  </Typography>
                  {skill.kind === "builtin" ? <OriginBadge official /> : null}
                </Box>
                {skill.description ? (
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {skill.description}
                  </Typography>
                ) : null}
              </ButtonBase>
              {isBusy(skill) ? (
                <CircularProgress size={14} color="inherit" sx={{ mx: 1, color: "text.secondary" }} />
              ) : null}
              <SettingsRowMenu items={menuItems(skill)} />
            </Box>
          </Fragment>
        ))}
      </Paper>
    </Box>
  );
}
