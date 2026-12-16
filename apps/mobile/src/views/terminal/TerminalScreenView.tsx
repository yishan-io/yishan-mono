import { memo, useMemo, useState } from "react";
import { FlatList, type LayoutChangeEvent, StyleSheet, Text, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import { type ScreenLine, type ScreenSpan, TERMINAL_COLORS } from "@/terminal/screenLines";
import { fitCells } from "@/terminal/terminalKeys";

const FONT_SIZE = 12;
const LINE_HEIGHT = 16;
const PADDING = 6;
const MEASURE_TEXT = "MMMMMMMMMM";

type Props = {
  lines: ScreenLine[];
  /** The screen measured a new size in cells. */
  onSize: (cols: number, rows: number) => void;
};

/** The terminal's rows, newest at the bottom, sized to fill the view. */
export default function TerminalScreenView({ lines, onSize }: Props) {
  const [cellWidth, setCellWidth] = useState(0);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const reversed = useMemo(() => [...lines].reverse(), [lines]);

  const report = (nextBox: { width: number; height: number }, width: number) => {
    const cells = fitCells(nextBox, { width, height: LINE_HEIGHT });
    if (cells) onSize(cells.cols, cells.rows);
  };
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const next = { width: width - PADDING * 2, height: height - PADDING * 2 };
    if (next.width === box.width && next.height === box.height) return;
    setBox(next);
    report(next, cellWidth);
  };
  const onMeasure = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width / MEASURE_TEXT.length;
    if (Math.abs(width - cellWidth) < 0.01) return;
    setCellWidth(width);
    report(box, width);
  };

  return (
    <View style={styles.screen} onLayout={onLayout}>
      <Text style={[styles.text, styles.measure]} onLayout={onMeasure} accessibilityElementsHidden>
        {MEASURE_TEXT}
      </Text>
      <FlatList
        inverted
        data={reversed}
        keyExtractor={(_line, index) => `${reversed.length - index}`}
        renderItem={({ item }) => <LineView line={item} />}
        contentContainerStyle={styles.content}
        initialNumToRender={60}
        windowSize={5}
      />
    </View>
  );
}

const LineView = memo(
  function LineView({ line }: { line: ScreenLine }) {
    let column = 0;
    const spans = line.spans.map((span) => {
      const start = column;
      column += span.text.length;
      return <SpanView key={start} span={span} />;
    });
    return (
      <Text style={styles.text} numberOfLines={1}>
        {spans.length === 0 ? " " : spans}
      </Text>
    );
  },
  (previous, next) => previous.line.key === next.line.key,
);

function SpanView({ span }: { span: ScreenSpan }) {
  return (
    <Text
      style={{
        color: span.color,
        backgroundColor: span.background,
        fontWeight: span.bold ? "700" : undefined,
        fontStyle: span.italic ? "italic" : undefined,
        textDecorationLine: span.underline ? "underline" : undefined,
        opacity: span.faint ? 0.6 : undefined,
      }}
    >
      {span.text}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: TERMINAL_COLORS.background },
  content: { padding: PADDING },
  text: { fontFamily: MONO_FONT, fontSize: FONT_SIZE, lineHeight: LINE_HEIGHT, color: TERMINAL_COLORS.foreground },
  measure: { position: "absolute", opacity: 0, left: 0, top: 0 },
});
