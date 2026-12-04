import type { TabsApi } from "@renderer/app/contracts/tabs";
import { openBrowser, openLink } from "@renderer/domains/browser";
import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { isAbsoluteUrl } from "./markdownTransform";

/** Opens a web link of a markdown document; with `tabs`, in a browser tab beside it. */
export async function openMarkdownLink(url: string, tabs?: TabsApi): Promise<void> {
  if (!isAbsoluteUrl(url)) return;
  if (tabs) {
    const key = openBrowser({ url });
    if (key) tabs.openInOppositePane(key);
    return;
  }
  const result = await openLink({ url });
  if (result.opened) return;
  showToast({
    severity: "error",
    title: i18n.t("files.preview.linkFailed"),
    message: i18n.t("files.preview.linkFailedDetail", { reason: result.reason }),
  });
}
