import { useState } from "react";

type RenameTab = { id: string; title: string; kind?: string };

/** The tab rename dialog's state: which tab is being renamed and what closing or saving does. */
export function useTabRename({
  selectedTabId,
  onSelectTab,
  onRenameTab,
}: {
  selectedTabId: string;
  onSelectTab: (tabId: string) => void;
  onRenameTab?: (tabId: string, title: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<RenameTab | null>(null);

  const close = () => {
    setOpen(false);
    setTab(null);
  };

  const beginRename = (target: RenameTab) => {
    // Only agent-chat tabs support rename for now.
    if (target.kind !== "agent-chat") {
      return;
    }
    if (target.id !== selectedTabId) {
      onSelectTab(target.id);
    }
    setTab(target);
    setOpen(true);
  };

  const save = (title: string) => {
    if (tab && onRenameTab) {
      onRenameTab(tab.id, title);
    }
    close();
  };

  return { beginRename, dialogProps: { open, currentTitle: tab?.title ?? "", onSave: save, onClose: close } };
}
