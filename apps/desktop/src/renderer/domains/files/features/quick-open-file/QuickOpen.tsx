import { quickOpenStore } from "../../state/quickOpenStore";
import { QuickOpenDialog } from "./QuickOpenDialog";

/** The quick-open dialog, while it is open. */
export function QuickOpen() {
  const { isOpen, close } = quickOpenStore();
  return isOpen ? <QuickOpenDialog onClose={close} /> : null;
}
