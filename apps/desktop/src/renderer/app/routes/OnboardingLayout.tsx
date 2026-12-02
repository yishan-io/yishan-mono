import { Box, Paper, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { AppMenuView } from "../features/app-menu/AppMenuView";

type Props = {
  icon: ReactNode;
  title: string;
  description: string;
  width: number;
  children: ReactNode;
};

/** First-run page: the app menu on top and one centered card. */
export function OnboardingLayout({ icon, title, description, width, children }: Props) {
  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <Box
        component="header"
        className="electron-webkit-app-region-drag"
        sx={{
          height: 42,
          minHeight: 42,
          px: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Box className="electron-webkit-app-region-no-drag">
          <AppMenuView iconOnly />
        </Box>
      </Box>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          px: { xs: 2, sm: 3 },
          py: { xs: 3, sm: 5 },
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "auto",
        }}
      >
        <Paper
          elevation={0}
          sx={{
            width: `min(100%, ${width}px)`,
            p: { xs: 2.5, sm: 4 },
            border: 1,
            borderColor: "divider",
            borderRadius: 3,
            bgcolor: "background.paper",
          }}
        >
          <Stack spacing={3}>
            <Stack
              spacing={1.25}
              sx={{
                alignItems: "center",
                textAlign: "center",
              }}
            >
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: 2,
                  display: "grid",
                  placeItems: "center",
                  color: "primary.main",
                  background: (theme) =>
                    `linear-gradient(135deg, ${theme.palette.primary.main}22, ${theme.palette.primary.main}08)`,
                }}
              >
                {icon}
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 650 }}>
                  {title}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{
                    color: "text.secondary",
                    mt: 0.75,
                  }}
                >
                  {description}
                </Typography>
              </Box>
            </Stack>
            {children}
          </Stack>
        </Paper>
      </Box>
    </Box>
  );
}
