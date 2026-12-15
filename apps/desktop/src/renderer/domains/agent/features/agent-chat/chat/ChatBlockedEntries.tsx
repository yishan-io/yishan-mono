import { Stack } from "@mui/material";
import { BlockedDomain, useBlockedDomains } from "./BlockedDomains";
import { BlockedWrite, useBlockedWrites } from "./BlockedWrites";
import { AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX } from "./ContentLayout";

/** What the write and network limits refused this chat and still would, each with a way to allow it. */
export function ChatBlockedEntries({ sessionId }: { sessionId: string }) {
  const folders = useBlockedWrites(sessionId);
  const domains = useBlockedDomains(sessionId);
  if (folders.length === 0 && domains.length === 0) return null;

  return (
    <Stack
      spacing={1}
      sx={{
        px: 2,
        pb: 1,
        maxWidth: AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX,
        width: "100%",
        alignSelf: "center",
        maxHeight: "30%",
        overflowY: "auto",
        flexShrink: 0,
      }}
    >
      {folders.map((folder) => (
        <BlockedWrite key={`write:${folder.folder}`} blocked={folder} />
      ))}
      {domains.map((domain) => (
        <BlockedDomain key={`domain:${domain.domain}`} blocked={domain} />
      ))}
    </Stack>
  );
}
