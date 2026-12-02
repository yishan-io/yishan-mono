import type { Virtualizer } from "@tanstack/react-virtual";
import { TreeRow } from "./TreeRow";
import type { VisibleRow } from "./types";

type Props = {
  rows: VisibleRow[];
  virtualizer: Virtualizer<HTMLDivElement, Element>;
};

/** Renders the rows of the file tree that are scrolled into view. */
export function FileTreeRows({ rows, virtualizer }: Props) {
  return (
    <div style={{ height: virtualizer.getTotalSize(), width: "100%", position: "relative" }}>
      {virtualizer.getVirtualItems().map((item) => {
        const row = rows[item.index];
        if (!row) return null;

        return (
          <div
            key={item.key}
            data-index={item.index}
            ref={virtualizer.measureElement}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              transform: `translateY(${item.start}px)`,
            }}
          >
            <TreeRow row={row} />
          </div>
        );
      })}
    </div>
  );
}
