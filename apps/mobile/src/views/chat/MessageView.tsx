import type { AgentSessionMessage } from "@yishan-io/core/daemon";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { summarizeToolArguments } from "@/agentChat/toolSummary";
import MarkdownView from "@/markdown/MarkdownView";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";

type TextLike = { type: string; text?: string };

function joinText(content: TextLike[]): string {
  return content.map((block) => (block.type === "text" ? (block.text ?? "") : "[image]")).join("\n");
}

/** One transcript message as the phone shows it; tool results stay folded into their calls. */
export default function MessageView({ message }: { message: AgentSessionMessage }) {
  const tokens = useThemeTokens();
  const muted = { color: tokens.colors.textSecondary };
  switch (message.role) {
    case "user":
      return (
        <View style={[styles.userBubble, { backgroundColor: tokens.colors.actionSelected }]}>
          <Text style={[styles.userText, { color: tokens.colors.textPrimary }]} selectable>
            {joinText(message.content)}
          </Text>
        </View>
      );
    case "assistant":
      return (
        <View style={styles.assistant}>
          {message.content.map((block, index) => {
            const key = `${block.type}-${index}`;
            if (block.type === "text") return block.text.trim() ? <MarkdownView key={key} text={block.text} /> : null;
            if (block.type === "thinking") return <ThinkingRow key={key} text={block.thinking} />;
            return <ToolCallRow key={key} name={block.name} summary={summarizeToolArguments(block.arguments)} />;
          })}
          {message.errorMessage ? (
            <Text style={[styles.note, { color: tokens.colors.tag.red }]}>{message.errorMessage}</Text>
          ) : null}
        </View>
      );
    case "toolResult":
      return message.isError ? (
        <Text style={[styles.note, { color: tokens.colors.tag.red }]}>{message.toolName} failed</Text>
      ) : null;
    case "custom":
      return message.display ? <MarkdownView text={joinText(message.content)} /> : null;
    case "compactionSummary":
      return <Text style={[styles.note, muted]}>Earlier messages were summarized to save context.</Text>;
    default:
      return null;
  }
}

function ThinkingRow({ text }: { text: string }) {
  const tokens = useThemeTokens();
  const [isOpen, setOpen] = useState(false);
  if (!text.trim()) return null;
  return (
    <Pressable onPress={() => setOpen(!isOpen)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}>
      <Text style={[styles.note, { color: tokens.colors.textSecondary }]} numberOfLines={isOpen ? undefined : 1}>
        {isOpen ? text : `Thinking · ${text.replace(/\s+/g, " ")}`}
      </Text>
    </Pressable>
  );
}

function ToolCallRow({ name, summary }: { name: string; summary: string }) {
  const tokens = useThemeTokens();
  return (
    <View style={[styles.tool, { borderColor: tokens.colors.secondary, backgroundColor: tokens.colors.backgroundApp }]}>
      <Text style={[styles.toolName, { color: tokens.colors.textPrimary }]}>{name}</Text>
      {summary ? (
        <Text style={[styles.toolSummary, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
          {summary}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  userText: { fontSize: 15, lineHeight: 22 },
  assistant: { gap: 10 },
  note: { fontSize: 13, lineHeight: 19 },
  tool: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  toolName: { fontSize: 13, fontWeight: "600" },
  toolSummary: { flex: 1, fontFamily: MONO_FONT, fontSize: 12 },
});
