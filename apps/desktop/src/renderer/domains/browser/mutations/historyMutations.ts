import { rendererQueryClient } from "@renderer/query/queryClient";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import type { BrowserHistoryEntry, BrowserHistoryGroup } from "@shared/contracts/desktopBridge/browser";
import { browserHistoryQuery } from "../queries/browserHistory";

/** Records a visit. A page visited before keeps what the visit does not know (its title or icon). */
export function addHistoryEntry(url: string, title: string, faviconUrl?: string): void {
  if (!url.trim()) return;
  const entry = { url, title: title || url, faviconUrl, visitedAt: new Date().toISOString() };
  void getDesktopHostBridge().history.append({ entry });
  rendererQueryClient.setQueryData(browserHistoryQuery.queryKey, (groups) =>
    groups ? withEntry(groups, entry, title) : groups,
  );
}

function withEntry(groups: BrowserHistoryGroup[], entry: BrowserHistoryEntry, title: string): BrowserHistoryGroup[] {
  const host = URL.canParse(entry.url) ? new URL(entry.url).host : entry.url;
  const group = groups.find((candidate) => candidate.host === host);
  if (!group) return [{ host, faviconUrl: entry.faviconUrl, entries: [entry] }, ...groups];

  const known = group.entries.find(({ url }) => url === entry.url);
  const entries = known
    ? group.entries.map((candidate) =>
        candidate === known
          ? {
              ...known,
              title: title || known.title,
              faviconUrl: entry.faviconUrl || known.faviconUrl,
              visitedAt: entry.visitedAt,
            }
          : candidate,
      )
    : [...group.entries, entry];
  const updated = { ...group, faviconUrl: entry.faviconUrl || group.faviconUrl, entries };
  return groups.map((candidate) => (candidate === group ? updated : candidate));
}
