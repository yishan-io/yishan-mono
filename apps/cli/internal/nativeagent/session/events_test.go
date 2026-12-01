package session

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// eventRecorder collects a session's events.
type eventRecorder struct {
	mu     sync.Mutex
	events []conversation.Event
}

func record(s *Session) (*eventRecorder, func()) {
	r := &eventRecorder{}
	return r, s.Subscribe(func(event conversation.Event) {
		r.mu.Lock()
		r.events = append(r.events, event)
		r.mu.Unlock()
	})
}

func (r *eventRecorder) all() []conversation.Event {
	r.mu.Lock()
	defer r.mu.Unlock()
	return slices.Clone(r.events)
}

func eventNames(events []conversation.Event) []string {
	names := make([]string, 0, len(events))
	for _, event := range events {
		name := strings.TrimPrefix(fmt.Sprintf("%T", event), "conversation.Event")
		switch e := event.(type) {
		case conversation.EventMessageStart:
			name += ":" + string(e.Message.Role)
		case conversation.EventMessageEnd:
			name += ":" + string(e.Message.Role)
		case conversation.EventMessageDelta:
			continue // checked separately
		}
		names = append(names, name)
	}
	return names
}

func TestEventsOfAToolTurn(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(
		t,
		"ev",
		f.workspace(t, "ev"),
		f.fauxModel(t, 0, callTool("ls", map[string]any{"path": "."}), reply("done")),
	)
	defer session.Stop()
	recorder, unsubscribe := record(session)
	defer unsubscribe()
	promptAndWait(t, session, "list")

	events := recorder.all()
	want := []string{
		"AgentStart",
		"TurnStart",
		"MessageStart:user",
		"MessageEnd:user",
		"MessageStart:assistant",
		"MessageEnd:assistant",
		"ToolStart",
		"ToolEnd",
		"MessageStart:toolResult",
		"MessageEnd:toolResult",
		"TurnEnd",
		"TurnStart",
		"MessageStart:assistant",
		"MessageEnd:assistant",
		"TurnEnd",
		"AgentEnd",
		"AgentSettled",
	}
	if got := eventNames(events); !slices.Equal(got, want) {
		t.Fatalf("events =\n%v\nwant\n%v", got, want)
	}
	assertMessageIdentity(t, events)
	assertToolCallDelta(t, events)
}

// Every message's start and end share a MessageID, and every end carries the
// persisted entry id.
func assertMessageIdentity(t *testing.T, events []conversation.Event) {
	t.Helper()
	var started string
	entries := map[string]bool{}
	for _, event := range events {
		switch e := event.(type) {
		case conversation.EventMessageStart:
			started = e.Message.MessageID
		case conversation.EventMessageDelta:
			if e.MessageID != started {
				t.Fatalf("delta for %s while %s streams", e.MessageID, started)
			}
		case conversation.EventMessageEnd:
			if e.Message.MessageID != started || started == "" {
				t.Fatalf("end id %q, start id %q", e.Message.MessageID, started)
			}
			if e.Message.EntryID == "" || entries[e.Message.EntryID] {
				t.Fatalf("%s message ended without a fresh entry id: %q", e.Message.Role, e.Message.EntryID)
			}
			entries[e.Message.EntryID] = true
		}
	}
}

func assertToolCallDelta(t *testing.T, events []conversation.Event) {
	t.Helper()
	for _, event := range events {
		if d, ok := event.(conversation.EventMessageDelta); ok && d.Kind == conversation.BlockToolCall &&
			d.Phase == conversation.PhaseStart {
			if d.ToolName != "ls" || d.ToolCallID == "" {
				t.Fatalf("tool call start delta = %+v", d)
			}
			return
		}
	}
	t.Fatal("no tool call start delta")
}

func TestTextDeltasReassembleTheFinalText(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "d", f.workspace(t, "d"), f.fauxModel(t, 200, longReply(40)))
	defer session.Stop()
	recorder, unsubscribe := record(session)
	defer unsubscribe()
	promptAndWait(t, session, "go")
	var streamed strings.Builder
	var final string
	deltas := 0
	for _, event := range recorder.all() {
		switch e := event.(type) {
		case conversation.EventMessageDelta:
			if e.Kind == conversation.BlockText && e.Phase == conversation.PhaseDelta {
				streamed.WriteString(e.Delta)
				deltas++
			}
		case conversation.EventMessageEnd:
			if e.Message.Role == conversation.RoleAssistant {
				final = e.Message.Content[0].Text
			}
		}
	}
	if deltas < 2 || streamed.String() != final {
		t.Fatalf("%d deltas reassembled %q, final %q", deltas, streamed.String(), final)
	}
}

func TestQueueRenameAndCompactionEvents(t *testing.T) {
	f := newFixture(t, fixtureOptions{settings: `{"compaction":{"keepRecentTokens":20,"reserveTokens":100}}`})
	session := f.open(
		t,
		"q",
		f.workspace(t, "q"),
		f.fauxModel(t, 200, longReply(200), reply("steered"), reply("## Summary\nsum"), reply("ctx")),
	)
	defer session.Stop()
	recorder, unsubscribe := record(session)
	defer unsubscribe()
	_, err := session.Prompt(t.Context(), strings.Repeat("dolor ", 60), PromptOptions{})
	mustNoErr(t, err)
	waitStreaming(t, session)
	_, err = session.Prompt(t.Context(), "also X", PromptOptions{Delivery: DeliverySteer})
	mustNoErr(t, err)
	waitIdle(t, session)
	mustNoErr(t, session.Rename("named"))
	_, err = session.Compact(t.Context(), "")
	mustNoErr(t, err)

	var queued, named, compacted bool
	for _, event := range recorder.all() {
		switch e := event.(type) {
		case conversation.EventQueue:
			queued = queued || slices.Contains(e.Steering, "also X")
		case conversation.EventSessionInfo:
			named = e.Name == "named"
		case conversation.EventCompactionEnd:
			compacted = e.Reason == "manual" && e.Result != nil && e.Result.FirstKeptEntryID != ""
		}
	}
	if !queued || !named || !compacted {
		t.Fatalf("queued=%v named=%v compacted=%v in %v", queued, named, compacted, eventNames(recorder.all()))
	}
}

func TestMessagesPagesTheTranscript(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "pg", f.workspace(t, "pg"), f.fauxModel(t, 0, reply("r1"), reply("r2"), reply("r3")))
	defer session.Stop()
	recorder, unsubscribe := record(session)
	for i := range 3 {
		promptAndWait(t, session, fmt.Sprintf("q%d", i+1))
	}
	unsubscribe()

	all, err := session.Messages(t.Context(), "", 0)
	mustNoErr(t, err)
	if len(all.Messages) != 6 || all.HasMore || all.Messages[0].Role != conversation.RoleUser ||
		all.Messages[5].Content[0].Text != "r3" {
		t.Fatalf("whole transcript = %+v", all)
	}
	var liveEntries []string
	for _, event := range recorder.all() {
		if end, ok := event.(conversation.EventMessageEnd); ok {
			liveEntries = append(liveEntries, end.Message.EntryID)
		}
	}
	for i, message := range all.Messages {
		if message.EntryID != liveEntries[i] || message.MessageID != message.EntryID {
			t.Fatalf(
				"history message %d ids = %s/%s, live entry %s",
				i,
				message.MessageID,
				message.EntryID,
				liveEntries[i],
			)
		}
	}
	last, err := session.Messages(t.Context(), "", 2)
	mustNoErr(t, err)
	if len(last.Messages) != 2 || !last.HasMore || last.Messages[1].Content[0].Text != "r3" {
		t.Fatalf("last page = %+v", last)
	}
	older, err := session.Messages(t.Context(), last.Messages[0].EntryID, 2)
	mustNoErr(t, err)
	if len(older.Messages) != 2 || older.Messages[1].Content[0].Text != "r2" {
		t.Fatalf("older page = %+v", older)
	}
	if _, err := session.Messages(t.Context(), "nope", 2); !errors.Is(err, ErrEntryNotFound) {
		t.Fatalf("unknown entry: %v", err)
	}
}

func TestHistoryShowsACompactionSummary(t *testing.T) {
	f := newFixture(t, fixtureOptions{settings: `{"compaction":{"keepRecentTokens":20,"reserveTokens":100}}`})
	session := f.open(
		t,
		"cs",
		f.workspace(t, "cs"),
		f.fauxModel(
			t,
			0,
			reply(strings.Repeat("lorem ", 60)),
			reply(strings.Repeat("ipsum ", 60)),
			reply("## Summary\nthe gist"),
			reply("ctx"),
		),
	)
	defer session.Stop()
	promptAndWait(t, session, strings.Repeat("dolor ", 60))
	promptAndWait(t, session, strings.Repeat("sit ", 60))
	_, err := session.Compact(t.Context(), "")
	mustNoErr(t, err)
	page, err := session.Messages(t.Context(), "", 0)
	mustNoErr(t, err)
	last := page.Messages[len(page.Messages)-1]
	if last.Role != conversation.RoleCompactionSummary || !strings.Contains(last.Summary, "the gist") ||
		last.TokensBefore == 0 {
		t.Fatalf("last history message = %+v", last)
	}
}

// A message with no event after it (a custom message while idle) is still
// delivered, with its entry id, once persistGrace passes.
func TestALoneMessageEndIsDeliveredAfterTheGrace(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "lone", f.workspace(t, "lone"), f.fauxModel(t, 0, reply("ok")))
	defer session.Stop()
	promptAndWait(t, session, "hi")
	recorder, unsubscribe := record(session)
	defer unsubscribe()
	noTurn := false
	mustNoErr(
		t,
		session.inner.SendCustomMessage(
			t.Context(),
			extension.CustomMessageRef{CustomType: "note", Content: "subagent done", Display: true},
			&extension.SendMessageOptions{TriggerTurn: &noTurn},
		),
	)
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		for _, event := range recorder.all() {
			if end, ok := event.(conversation.EventMessageEnd); ok && end.Message.Role == conversation.RoleCustom {
				if end.Message.EntryID == "" || end.Message.CustomType != "note" ||
					end.Message.Content[0].Text != "subagent done" {
					t.Fatalf("custom message end = %+v", end.Message)
				}
				return
			}
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("the custom message end never arrived: %v", eventNames(recorder.all()))
}
