import { Button, type ButtonProps } from "@mui/material";

/** A title bar button that shows its outline only on hover. */
export function TitleBarButton({ sx, ...props }: ButtonProps) {
  return (
    <Button
      size="small"
      variant="outlined"
      sx={[
        {
          color: "text.secondary",
          borderColor: "transparent",
          bgcolor: "transparent",
          "&:hover": { borderColor: "divider", bgcolor: "action.hover" },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...props}
    />
  );
}
