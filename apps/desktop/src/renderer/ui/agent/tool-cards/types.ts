/** What every tool card shows of its call's outcome. */
export type ToolResultProps = {
  /** Result text; empty while there is none. */
  output: string;
  isError: boolean;
};

/** A short colored label on a tool card. */
export type ToolBadge = { label: string; color: string };
