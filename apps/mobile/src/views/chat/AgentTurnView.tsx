import { formatTurnDuration, type TurnRow } from "@yishan-io/core/agentChat";
import type { TFunction } from "i18next";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import MarkdownView from "@/markdown/MarkdownView";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ThinkingBlock from "@/views/chat/ThinkingBlock";
import ToolGroupView from "@/views/chat/ToolGroupView";
import { useRememberedToggle } from "@/views/chat/useRememberedToggle";
import Icon from "@/views/icon/Icon";

const TICK_MS = 1000;

/** The clock of a live "working 12s", ticking once a second while `isActive`. */
function useLiveNow(isActive: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [isActive]);
  return now;
}

function headerText(turn: TurnRow, now: number, t: TFunction): string | null {
  if (turn.isWorking) {
    return turn.startedAtMs === undefined
      ? t("agentChat.turn.working")
      : t("agentChat.turn.workingDuration", { duration: formatTurnDuration(Math.max(0, now - turn.startedAtMs)) });
  }
  return turn.workedDurationMs === null
    ? null
    : t("agentChat.turn.worked", { duration: formatTurnDuration(turn.workedDurationMs) });
}

/**
 * One assistant turn, as on the desktop: a header with the live "working Ns" or "Worked Ns", and a tap that folds
 * its thinking and tool calls. The closing answer stays visible; a running turn is always open.
 */
export default function AgentTurnView({ turn }: { turn: TurnRow }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [isCollapsed, toggleCollapsed] = useRememberedToggle(`turn:${turn.id}`);
  const isExpanded = !isCollapsed || turn.isWorking;
  const now = useLiveNow(turn.isWorking && turn.startedAtMs !== undefined);
  const hasBody = turn.blocks.length > 0;
  const header = headerText(turn, now, t);
  const summary = turn.summary;
  return (
    <View style={styles.turn}>
      {header || hasBody ? (
        <Pressable
          onPress={toggleCollapsed}
          disabled={turn.isWorking || !hasBody}
          style={styles.header}
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
        >
          {turn.isWorking ? <ActivityIndicator size="small" color={tokens.colors.textSecondary} /> : null}
          {header ? <Text style={[styles.headerText, { color: tokens.colors.textSecondary }]}>{header}</Text> : null}
          {hasBody ? (
            <Icon icon={isExpanded ? ChevronDown : ChevronRight} size="sm" color={tokens.colors.textSecondary} />
          ) : null}
        </Pressable>
      ) : null}
      {isExpanded && hasBody ? (
        <View style={styles.body}>
          {turn.blocks.map((block, index) =>
            block.kind === "text" ? (
              <MarkdownView
                // biome-ignore lint/suspicious/noArrayIndexKey: text blocks have no id, and a turn's blocks only grow at the end
                key={`${turn.id}-text-${index}`}
                text={block.text}
              />
            ) : block.kind === "thinking" ? (
              <ThinkingBlock key={block.key} block={block} />
            ) : (
              <ToolGroupView key={block.id} group={block} showsRunning={turn.isWorking} />
            ),
          )}
        </View>
      ) : null}
      {summary && (summary.thinking.length > 0 || summary.text) ? (
        <View style={styles.body}>
          {summary.thinking.map((block) => (
            <ThinkingBlock key={block.key} block={block} />
          ))}
          {summary.text ? <MarkdownView text={summary.text} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  turn: { gap: 6 },
  header: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 32 },
  headerText: { fontSize: 13 },
  body: { gap: 8 },
});
