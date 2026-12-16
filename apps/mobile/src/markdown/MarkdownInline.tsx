import type { PhrasingContent } from "mdast";
import { Linking, Text } from "react-native";

import type { MarkdownStyles } from "@/markdown/markdownStyles";

/** The words of inline Markdown, as nested Text. */
export function MarkdownInline({ nodes, styles }: { nodes: PhrasingContent[]; styles: MarkdownStyles }) {
  // biome-ignore lint/suspicious/noArrayIndexKey: Markdown nodes have no id; the text is parsed again on each change
  return nodes.map((node, index) => <InlineNode key={`${node.type}-${index}`} node={node} styles={styles} />);
}

function InlineNode({ node, styles }: { node: PhrasingContent; styles: MarkdownStyles }) {
  switch (node.type) {
    case "text":
      return node.value;
    case "strong":
      return (
        <Text style={styles.strong}>
          <MarkdownInline nodes={node.children} styles={styles} />
        </Text>
      );
    case "emphasis":
      return (
        <Text style={styles.emphasis}>
          <MarkdownInline nodes={node.children} styles={styles} />
        </Text>
      );
    case "delete":
      return (
        <Text style={styles.delete}>
          <MarkdownInline nodes={node.children} styles={styles} />
        </Text>
      );
    case "inlineCode":
      return <Text style={styles.inlineCode}> {node.value} </Text>;
    case "link":
      return (
        <Text style={styles.link} onPress={() => void Linking.openURL(node.url)}>
          <MarkdownInline nodes={node.children} styles={styles} />
        </Text>
      );
    case "break":
      return "\n";
    case "image":
      return node.alt ? `[${node.alt}]` : "[image]";
    case "html":
      return node.value;
    default:
      return null;
  }
}
