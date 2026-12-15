package points

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
)

const (
	// minQuoteRunes is the shortest quote checked as a piece of a message; a
	// shorter one must be the whole message ("ok", "可以").
	minQuoteRunes = 4
	maxQuoteRunes = 200
	maxTitleRunes = 120
	maxRefRunes   = 64
	maxSumRunes   = 400
)

// Change is one update of a chat's list, saved together with its new mark.
type Change struct {
	// Saved are the points created or changed.
	Saved []Point
	// Removed are the ids of points merged into others.
	Removed []string
}

// operation is one change the model asks for.
type operation struct {
	Op      string   `json:"op"`
	ID      string   `json:"id"`
	IDs     []string `json:"ids"`
	Into    string   `json:"into"`
	Title   string   `json:"title"`
	State   State    `json:"state"`
	Summary string   `json:"summary"`
	Ref     string   `json:"ref"`
	Message string   `json:"message"`
	Quote   string   `json:"quote"`
}

// parseOperations reads the model's answer; a code fence around it is
// tolerated.
func parseOperations(answer string) ([]operation, error) {
	text := strings.TrimSpace(answer)
	if start, end := strings.Index(text, "{"), strings.LastIndex(text, "}"); start >= 0 && end > start {
		text = text[start : end+1]
	}
	var parsed struct {
		Operations []operation `json:"operations"`
	}
	if err := json.Unmarshal([]byte(text), &parsed); err != nil {
		return nil, fmt.Errorf("read the model's answer: %w", err)
	}
	return parsed.Operations, nil
}

// batch is what one request showed the model: the new messages and the list,
// each under the short id the prompt used (m1, p1).
type batch struct {
	turns  []Turn
	byID   map[string]Turn
	points []*Point
	byRef  map[string]*Point
	now    int64
	// changed are the points touched, in order.
	changed []*Point
	removed []string
}

func newBatch(turns []Turn, list []Point, now int64) *batch {
	b := &batch{turns: turns, byID: map[string]Turn{}, byRef: map[string]*Point{}, now: now}
	for i, turn := range turns {
		b.byID[messageRef(i)] = turn
	}
	for i := range list {
		point := list[i]
		b.points = append(b.points, &point)
		b.byRef[pointRef(i)] = &point
	}
	return b
}

func messageRef(index int) string { return fmt.Sprintf("m%d", index+1) }
func pointRef(index int) string   { return fmt.Sprintf("p%d", index+1) }

// apply checks each operation and applies the ones that pass; it returns how
// many it rejected.
func (b *batch) apply(ops []operation) int {
	rejected := 0
	for _, op := range ops {
		var ok bool
		switch op.Op {
		case "create":
			ok = b.create(op)
		case "update":
			ok = b.update(op)
		case "merge":
			ok = b.merge(op)
		}
		if !ok {
			rejected++
		}
	}
	return rejected
}

func (b *batch) create(op operation) bool {
	turn, quote, ok := b.anchor(op.Message, op.Quote)
	title := clip(op.Title, maxTitleRunes)
	if !ok || title == "" {
		return false
	}
	state := op.State
	if !state.valid() {
		state = StateOpen
	}
	point := &Point{
		ID: uuid.NewString(), Title: title, State: state, Summary: clip(op.Summary, maxSumRunes),
		Ref: clip(op.Ref, maxRefRunes), MessageID: turn.ID, Quote: quote, CreatedAt: b.now, UpdatedAt: b.now,
	}
	b.byRef[pointRef(len(b.points))] = point
	b.points = append(b.points, point)
	b.touch(point)
	return true
}

func (b *batch) update(op operation) bool {
	point := b.byRef[op.ID]
	turn, quote, ok := b.anchor(op.Message, op.Quote)
	if point == nil || !ok {
		return false
	}
	if point.DismissedAt != 0 {
		if turn.Role != RoleUser { // only the user brings a dismissed point back
			return false
		}
		point.DismissedAt = 0
	}
	if title := clip(op.Title, maxTitleRunes); title != "" {
		point.Title = title
	}
	if op.State.valid() {
		point.State = op.State
	}
	if summary := clip(op.Summary, maxSumRunes); summary != "" {
		point.Summary = summary
	}
	if ref := clip(op.Ref, maxRefRunes); ref != "" {
		point.Ref = ref
	}
	point.MessageID, point.Quote, point.UpdatedAt = turn.ID, quote, b.now
	b.touch(point)
	return true
}

// merge folds points into one; its state is the least settled of the parts.
// Dismissed points are never merged.
func (b *batch) merge(op operation) bool {
	into := b.byRef[op.Into]
	if into == nil || into.DismissedAt != 0 {
		return false
	}
	state := into.State
	var parts []*Point
	for _, ref := range op.IDs {
		part := b.byRef[ref]
		if part == nil || part == into || part.DismissedAt != 0 || containsPoint(parts, part) {
			continue
		}
		parts = append(parts, part)
		state = lessSettled(state, part.State)
	}
	if len(parts) == 0 {
		return false
	}
	for _, part := range parts {
		b.removed = append(b.removed, part.ID)
		b.drop(part)
	}
	if title := clip(op.Title, maxTitleRunes); title != "" {
		into.Title = title
	}
	if summary := clip(op.Summary, maxSumRunes); summary != "" {
		into.Summary = summary
	}
	into.State, into.UpdatedAt = state, b.now
	b.touch(into)
	return true
}

// anchor finds the message a quote is in: the one named, or else the one new
// message that holds it (models sometimes name the wrong one).
func (b *batch) anchor(messageRef, quote string) (Turn, string, bool) {
	quote = strings.TrimSpace(quote)
	needle := normalize(quote)
	if needle == "" {
		return Turn{}, "", false
	}
	if turn, ok := b.byID[messageRef]; ok && quoted(turn.Text, needle) {
		return turn, clip(quote, maxQuoteRunes), true
	}
	var found []Turn
	for _, turn := range b.turns {
		if quoted(turn.Text, needle) {
			found = append(found, turn)
		}
	}
	if len(found) != 1 {
		return Turn{}, "", false
	}
	return found[0], clip(quote, maxQuoteRunes), true
}

// quoted reports whether a normalized quote is in a message: a short quote
// must be the whole message.
func quoted(text, needle string) bool {
	haystack := normalize(text)
	if utf8.RuneCountInString(needle) < minQuoteRunes {
		return haystack == needle
	}
	return strings.Contains(haystack, needle)
}

var (
	markup     = regexp.MustCompile("[*`_]+")
	whitespace = regexp.MustCompile(`\s+`)
)

// normalize lets a quote match the way models copy text: full-width and
// half-width punctuation alike, markdown emphasis and code marks dropped,
// runs of whitespace as one space, case ignored.
func normalize(text string) string {
	text = norm.NFKC.String(text)
	text = markup.ReplaceAllString(text, "")
	text = whitespace.ReplaceAllString(text, " ")
	return strings.ToLower(strings.TrimSpace(text))
}

func (b *batch) touch(point *Point) {
	if !containsPoint(b.changed, point) {
		b.changed = append(b.changed, point)
	}
}

func (b *batch) drop(point *Point) {
	kept := b.changed[:0]
	for _, changed := range b.changed {
		if changed != point {
			kept = append(kept, changed)
		}
	}
	b.changed = kept
	for ref, p := range b.byRef {
		if p == point {
			delete(b.byRef, ref)
		}
	}
}

// change is what to save.
func (b *batch) change() Change {
	change := Change{Removed: b.removed}
	for _, point := range b.changed {
		change.Saved = append(change.Saved, *point)
	}
	return change
}

// visible are the points not dismissed and not merged away.
func (b *batch) visible() int {
	count := 0
	for _, point := range b.points {
		if point.DismissedAt == 0 && !containsID(b.removed, point.ID) {
			count++
		}
	}
	return count
}

// settledOrder ranks states from least to most settled.
var settledOrder = map[State]int{
	StateWaiting: 0, StateOpen: 1, StateNotDiscussed: 2, StateParked: 3, StateSettled: 4,
}

func lessSettled(a, b State) State {
	if settledOrder[b] < settledOrder[a] {
		return b
	}
	return a
}

func containsPoint(list []*Point, point *Point) bool {
	for _, p := range list {
		if p == point {
			return true
		}
	}
	return false
}

func containsID(list []string, id string) bool {
	for _, v := range list {
		if v == id {
			return true
		}
	}
	return false
}

func clip(text string, limit int) string {
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) <= limit {
		return text
	}
	return strings.TrimSpace(string([]rune(text)[:limit]))
}
