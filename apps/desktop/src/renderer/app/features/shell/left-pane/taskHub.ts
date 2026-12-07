import { toggleOverlayPanel } from "./toggleOverlayPanel";

/** Opens the task hub in place of any workspace, or closes it when it is open. */
export function toggleTaskHub(): void {
  toggleOverlayPanel("tasks");
}
