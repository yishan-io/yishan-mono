import { useState } from "react";
import { fileTreeStore } from "../../state/fileTreeStore";
import { QuickOpenDialog } from "./QuickOpenDialog";

/** Opens the quick-open dialog each time a file search is requested. */
export function FileSearchOverlay() {
  const requestKey = fileTreeStore((state) => state.fileSearchRequestKey);
  const [closedKey, setClosedKey] = useState(requestKey);
  if (requestKey <= closedKey) return null;

  return <QuickOpenDialog key={requestKey} onClose={() => setClosedKey(requestKey)} />;
}
