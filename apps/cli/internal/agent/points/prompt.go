package points

import (
	_ "embed"
	"encoding/json"
	"strings"
	"unicode/utf8"
)

// systemPrompt says what a point is and how to answer with operations.
//
//go:embed prompt.md
var systemPrompt string

// tidyPrompt asks to merge points that are parts of one.
//
//go:embed tidy.md
var tidyPrompt string

const (
	// maxChunkRunes bounds the messages of one request.
	maxChunkRunes = 40000
	// maxTurnRunes bounds one message; long pastes are cut.
	maxTurnRunes = 4000
	// tidyAbove is how many visible points start a tidy request.
	tidyAbove = 8
)

// listing is the list as the model sees it, one JSON object a line, under
// the short ids of the batch.
func (b *batch) listing() string {
	var lines []string
	for i, point := range b.points {
		if containsID(b.removed, point.ID) {
			continue
		}
		entry := map[string]any{
			"id": pointRef(i), "title": point.Title, "state": point.State, "summary": point.Summary,
		}
		if point.Ref != "" {
			entry["ref"] = point.Ref
		}
		if point.DismissedAt != 0 {
			entry["dismissed"] = true
		}
		raw, _ := json.Marshal(entry)
		lines = append(lines, string(raw))
	}
	if len(lines) == 0 {
		return "(empty)"
	}
	return strings.Join(lines, "\n")
}

// request is one update request: the list and the new messages.
func (b *batch) request() string {
	var text strings.Builder
	text.WriteString("Current list:\n")
	text.WriteString(b.listing())
	text.WriteString("\n\nNew messages:\n\n")
	for i, turn := range b.turns {
		text.WriteString("### " + messageRef(i) + " " + turn.Role + "\n")
		text.WriteString(clip(turn.Text, maxTurnRunes) + "\n\n")
	}
	return text.String()
}

// chunks splits new turns into requests of at most maxChunkRunes, oldest
// first. Turns that are only tool calls are left out.
func chunks(turns []Turn) [][]Turn {
	var out [][]Turn
	var current []Turn
	size := 0
	for _, turn := range turns {
		if onlyToolCalls(turn) {
			continue
		}
		runes := utf8.RuneCountInString(clip(turn.Text, maxTurnRunes))
		if size > 0 && size+runes > maxChunkRunes {
			out = append(out, current)
			current, size = nil, 0
		}
		current = append(current, turn)
		size += runes
	}
	if len(current) > 0 {
		out = append(out, current)
	}
	return out
}
