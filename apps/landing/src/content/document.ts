/** A block of a plain text page such as About or Privacy. */
export type DocBlock =
  | { type: "h2"; text: string }
  | { type: "p"; text: string; link?: { label: string; href: string } }
  | { type: "list"; items: { lead?: string; text: string }[] };

export type DocPage = {
  title: string;
  updated?: string;
  blocks: DocBlock[];
};
