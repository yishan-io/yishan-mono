import type { List, RootContent, Table } from "mdast";
import { useMemo } from "react";
import { ScrollView, Text, View } from "react-native";

import { MarkdownInline } from "@/markdown/MarkdownInline";
import { createMarkdownStyles, HEADING_SIZES, type MarkdownStyles } from "@/markdown/markdownStyles";
import { parseMarkdown } from "@/markdown/parseMarkdown";
import { useThemeTokens } from "@/theme/useThemeTokens";

/** Renders Markdown text as native views. */
export default function MarkdownView({ text }: { text: string }) {
  const tokens = useThemeTokens();
  const styles = useMemo(() => createMarkdownStyles(tokens), [tokens]);
  const root = useMemo(() => parseMarkdown(text), [text]);
  return <MarkdownBlocks nodes={root.children} styles={styles} />;
}

function MarkdownBlocks({ nodes, styles }: { nodes: RootContent[]; styles: MarkdownStyles }) {
  return (
    <View style={styles.block}>
      {nodes.map((node, index) => (
        <BlockNode
          // biome-ignore lint/suspicious/noArrayIndexKey: Markdown nodes have no id; the text is parsed again on each change
          key={`${node.type}-${index}`}
          node={node}
          styles={styles}
        />
      ))}
    </View>
  );
}

function BlockNode({ node, styles }: { node: RootContent; styles: MarkdownStyles }) {
  switch (node.type) {
    case "paragraph":
      return (
        <Text style={styles.paragraph} selectable>
          <MarkdownInline nodes={node.children} styles={styles} />
        </Text>
      );
    case "heading":
      return (
        <Text style={[styles.heading, { fontSize: HEADING_SIZES[node.depth] ?? 15 }]}>
          <MarkdownInline nodes={node.children} styles={styles} />
        </Text>
      );
    case "code":
      return (
        <ScrollView horizontal style={styles.codeBlock}>
          <Text style={styles.codeText} selectable>
            {node.value}
          </Text>
        </ScrollView>
      );
    case "blockquote":
      return (
        <View style={styles.quote}>
          <MarkdownBlocks nodes={node.children} styles={styles} />
        </View>
      );
    case "list":
      return <ListBlock list={node} styles={styles} />;
    case "table":
      return <TableBlock table={node} styles={styles} />;
    case "thematicBreak":
      return <View style={styles.rule} />;
    case "html":
      return <Text style={styles.paragraph}>{node.value}</Text>;
    default:
      return null;
  }
}

function ListBlock({ list, styles }: { list: List; styles: MarkdownStyles }) {
  const start = list.start ?? 1;
  return (
    <View style={styles.block}>
      {list.children.map((item, index) => {
        const marker =
          item.checked === true ? "☑" : item.checked === false ? "☐" : list.ordered ? `${start + index}.` : "•";
        return (
          <View key={item.position?.start.offset ?? marker} style={styles.listItem}>
            <Text style={styles.bullet}>{marker}</Text>
            <View style={styles.listItemBody}>
              <MarkdownBlocks nodes={item.children} styles={styles} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** A table as aligned monospace rows, scrolled sideways: wide tables do not fit a phone. */
function TableBlock({ table, styles }: { table: Table; styles: MarkdownStyles }) {
  const rows = table.children.map((row) => row.children.map((cell) => cellText(cell.children)));
  const widths = rows.reduce<number[]>(
    (max, row) => row.map((cell, index) => Math.max(max[index] ?? 0, cell.length)),
    [],
  );
  const lines = rows.map((row) => row.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join("  "));
  if (lines.length > 1) lines.splice(1, 0, widths.map((width) => "─".repeat(width)).join("  "));
  return (
    <ScrollView horizontal style={styles.codeBlock}>
      <Text style={styles.codeText}>{lines.join("\n")}</Text>
    </ScrollView>
  );
}

function cellText(nodes: { type: string; value?: string; children?: unknown[] }[]): string {
  return nodes.map((node) => node.value ?? (node.children ? cellText(node.children as typeof nodes) : "")).join("");
}
