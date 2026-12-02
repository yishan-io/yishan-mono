import { Box } from "@mui/material";
import { useState } from "react";
import { LuGlobe } from "react-icons/lu";

/** A page's favicon, or a globe while it has none or fails to load. */
export function FaviconIcon({ url, size }: { url?: string; size: number }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return <LuGlobe size={size} />;
  }

  return (
    <Box
      component="img"
      src={url}
      alt=""
      sx={{ width: size, height: size, flexShrink: 0, objectFit: "contain" }}
      onError={() => setFailed(true)}
    />
  );
}
