package sidequestion_test

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/agent/sidequestion"
	"yishan/apps/cli/internal/agent/sidequestion/store"
	"yishan/apps/cli/internal/eventbus"
	"yishan/apps/cli/internal/platform/sqlite"
)

// ask is one question a fake chat got; the test answers it through reply.
type ask struct {
	question string
	earlier  []sidequestion.Answered
	onText   func(string)
	reply    chan error // nil answers "answer"
}

type fakeChats struct{ asks chan ask }

func (c fakeChats) SideQuestionWorkspace(sessionID string) (string, error) {
	if sessionID == "closed" {
		return "", errors.New("the chat is not open")
	}
	return "w1", nil
}

func (c fakeChats) AnswerSideQuestion(
	ctx context.Context, _, question string, earlier []sidequestion.Answered, onText func(string),
) (string, error) {
	asked := ask{question: question, earlier: earlier, onText: onText, reply: make(chan error, 1)}
	c.asks <- asked
	select {
	case err := <-asked.reply:
		if err != nil {
			return "", err
		}
		return "answer", nil
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

type fixture struct {
	*sidequestion.Service
	asks   chan ask
	events <-chan eventbus.Event
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	bus := eventbus.New()
	_, events := bus.Subscribe()
	chats := fakeChats{asks: make(chan ask, 16)}
	service := sidequestion.NewService(sidequestion.Deps{
		Store: store.NewSideQuestions(database), Events: bus, Chats: chats,
	})
	t.Cleanup(service.Shutdown)
	return &fixture{Service: service, asks: chats.asks, events: events}
}

func (f *fixture) ask(t *testing.T, params sidequestion.AskParams) (sidequestion.Item, ask) {
	t.Helper()
	item, err := f.Ask(t.Context(), params)
	if err != nil {
		t.Fatal(err)
	}
	f.changed(t, item.ID)
	return item, f.asked(t)
}

func (f *fixture) asked(t *testing.T) ask {
	t.Helper()
	select {
	case asked := <-f.asks:
		return asked
	case <-time.After(5 * time.Second):
		t.Fatal("the chat was not asked")
		return ask{}
	}
}

// changed waits for the next event and checks that it names the item.
func (f *fixture) changed(t *testing.T, itemID string) {
	t.Helper()
	select {
	case event := <-f.events:
		want := sidequestion.Changed{SessionID: "s1", SideQuestionID: itemID}
		if event.Topic != eventbus.TopicSideQuestionChanged || event.Payload != want {
			t.Fatalf("event = %+v, want %+v", event, want)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("no event")
	}
}

// last returns the newest exchange of the chat's only item.
func (f *fixture) last(t *testing.T) sidequestion.Exchange {
	t.Helper()
	listed, err := f.List(t.Context(), sidequestion.ListParams{SessionID: "s1"})
	if err != nil || len(listed.SideQuestions) != 1 {
		t.Fatalf("items = %+v, %v", listed, err)
	}
	exchanges := listed.SideQuestions[0].Exchanges
	return exchanges[len(exchanges)-1]
}

func TestService_AnswersAndFollowsUpWithTheItemsOwnHistory(t *testing.T) {
	f := newFixture(t)
	other, asked := f.ask(t, sidequestion.AskParams{SessionID: "s1", Question: "another topic"})
	asked.reply <- nil
	f.changed(t, other.ID)
	if _, err := f.Delete(t.Context(), sidequestion.RefParams{SideQuestionID: other.ID}); err != nil {
		t.Fatal(err)
	}
	f.changed(t, other.ID)

	quote := &sidequestion.Quote{Text: "the quoted text", MessageID: "m1"}
	item, asked := f.ask(t, sidequestion.AskParams{SessionID: "s1", Quote: quote})
	if !strings.Contains(asked.question, "the quoted text") || !strings.Contains(asked.question, "Explain this.") {
		t.Fatalf("prompt = %q", asked.question)
	}
	if got := f.last(t); got.State != sidequestion.StateRunning || got.Question != "" {
		t.Fatalf("running exchange = %+v", got)
	}
	asked.reply <- nil
	f.changed(t, item.ID)
	if got := f.last(t); got.State != sidequestion.StateDone || got.Answer != "answer" || got.FinishedAt == 0 {
		t.Fatalf("answered exchange = %+v", got)
	}

	_, asked = f.ask(t, sidequestion.AskParams{SessionID: "s1", SideQuestionID: item.ID, Question: " why? "})
	asked.reply <- nil
	f.changed(t, item.ID)
	if want := []sidequestion.Answered{{Question: "Explain this.", Answer: "answer"}}; !reflect.DeepEqual(
		asked.earlier, want) {
		t.Fatalf("history = %+v, want %+v", asked.earlier, want)
	}
	if !strings.Contains(asked.question, "the quoted text") || !strings.Contains(asked.question, "\nwhy?\n") {
		t.Fatalf("follow-up prompt = %q", asked.question)
	}
}

func codeQuote(file sidequestion.QuoteFile) sidequestion.AskParams {
	return sidequestion.AskParams{SessionID: "s1", Quote: &sidequestion.Quote{Text: "+x := 1", File: &file}}
}

func TestService_AsksAboutLinesOfADiffWithTheirFileAndLines(t *testing.T) {
	f := newFixture(t)
	file := sidequestion.QuoteFile{Path: "src/a.go", Side: sidequestion.SideNew, StartLine: 12, EndLine: 14}
	_, asked := f.ask(t, codeQuote(file))
	for _, want := range []string{"lines 12-14 of src/a.go, as they are after the change", "<diff>\n+x := 1\n</diff>"} {
		if !strings.Contains(asked.question, want) {
			t.Fatalf("prompt = %q, want it to hold %q", asked.question, want)
		}
	}
	asked.reply <- nil
}

func TestService_FailuresAreKeptAndCanBeAskedAgain(t *testing.T) {
	tests := []struct {
		name    string
		err     error
		failure sidequestion.Failure
		message string
	}{
		{"unsupported", sidequestion.ErrUnsupported, sidequestion.FailureUnsupported, ""},
		{"chat ended", sidequestion.ErrInterrupted, sidequestion.FailureInterrupted, ""},
		{"other", errors.New("overloaded"), sidequestion.FailureError, "overloaded"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			f := newFixture(t)
			item, asked := f.ask(t, sidequestion.AskParams{SessionID: "s1", Question: "why?"})
			asked.reply <- test.err
			f.changed(t, item.ID)
			got := f.last(t)
			if got.State != sidequestion.StateFailed || got.Failure != test.failure ||
				!strings.Contains(got.ErrorMessage, test.message) {
				t.Fatalf("exchange = %+v", got)
			}
			if _, err := f.Retry(t.Context(), sidequestion.RefParams{SideQuestionID: item.ID}); err != nil {
				t.Fatal(err)
			}
			f.changed(t, item.ID)
			again := f.asked(t)
			if again.question != asked.question || len(again.earlier) != 0 {
				t.Fatalf("asked again = %+v", again)
			}
			again.reply <- nil
			f.changed(t, item.ID)
			if got := f.last(t); got.State != sidequestion.StateDone || got.Failure != "" || got.ErrorMessage != "" {
				t.Fatalf("exchange after retry = %+v", got)
			}
			if _, err := f.Retry(t.Context(), sidequestion.RefParams{SideQuestionID: item.ID}); err == nil {
				t.Fatal("an answered question was asked again")
			}
		})
	}
}

func TestService_CancelStopsOnlyThatItem(t *testing.T) {
	f := newFixture(t)
	item, _ := f.ask(t, sidequestion.AskParams{SessionID: "s1", Question: "why?"})
	follow := sidequestion.AskParams{SessionID: "s1", SideQuestionID: item.ID, Question: "and?"}
	if _, err := f.Ask(t.Context(), follow); err == nil {
		t.Fatal("a follow-up was accepted while the item waits for its answer")
	}
	if _, err := f.Cancel(t.Context(), sidequestion.RefParams{SideQuestionID: "unknown"}); err != nil {
		t.Fatal(err)
	}
	if got := f.last(t); got.State != sidequestion.StateRunning {
		t.Fatalf("exchange = %+v, want it running", got)
	}
	if _, err := f.Cancel(t.Context(), sidequestion.RefParams{SideQuestionID: item.ID}); err != nil {
		t.Fatal(err)
	}
	f.changed(t, item.ID)
	if got := f.last(t); got.State != sidequestion.StateCancelled || got.ErrorMessage != "" {
		t.Fatalf("exchange = %+v, want it cancelled", got)
	}
}

func TestService_DeleteStopsTheRunningQuestion(t *testing.T) {
	f := newFixture(t)
	item, _ := f.ask(t, sidequestion.AskParams{SessionID: "s1", Question: "why?"})
	if _, err := f.Delete(t.Context(), sidequestion.RefParams{SideQuestionID: item.ID}); err != nil {
		t.Fatal(err)
	}
	f.changed(t, item.ID)
	f.Shutdown() // waits for the ask to end
	if len(f.events) != 0 {
		t.Fatalf("a deleted item sent %+v", <-f.events)
	}
	listed, err := f.List(t.Context(), sidequestion.ListParams{SessionID: "s1"})
	if err != nil || len(listed.SideQuestions) != 0 {
		t.Fatalf("items = %+v, %v", listed, err)
	}
}

func TestService_ShutdownInterruptsRunningQuestions(t *testing.T) {
	f := newFixture(t)
	f.ask(t, sidequestion.AskParams{SessionID: "s1", Question: "why?"})
	f.Shutdown()
	if got := f.last(t); got.State != sidequestion.StateFailed || got.Failure != sidequestion.FailureInterrupted {
		t.Fatalf("exchange = %+v, want it interrupted", got)
	}
	if _, err := f.Ask(t.Context(), sidequestion.AskParams{SessionID: "s1", Question: "more"}); err == nil {
		t.Fatal("a stopped service took a question")
	}
}

func TestService_AskRefusesBadInput(t *testing.T) {
	f := newFixture(t)
	quote := &sidequestion.Quote{Text: "text"}
	tests := []struct {
		name   string
		params sidequestion.AskParams
	}{
		{"no chat", sidequestion.AskParams{Question: "why?"}},
		{"nothing to ask", sidequestion.AskParams{SessionID: "s1", Question: "  "}},
		{"blank quote", sidequestion.AskParams{SessionID: "s1", Quote: &sidequestion.Quote{Text: " "}}},
		{"chat not open", sidequestion.AskParams{SessionID: "closed", Question: "why?"}},
		{"unknown item", sidequestion.AskParams{SessionID: "s1", SideQuestionID: "x", Question: "why?"}},
		{"quote in a follow-up", sidequestion.AskParams{
			SessionID: "s1", SideQuestionID: "x", Question: "why?", Quote: quote,
		}},
		{"too long", sidequestion.AskParams{SessionID: "s1", Question: strings.Repeat("a", 64<<10+1)}},
		{"file without a path", codeQuote(sidequestion.QuoteFile{
			Side: sidequestion.SideNew, StartLine: 1, EndLine: 1,
		})},
		{"file on no side", codeQuote(sidequestion.QuoteFile{Path: "a.go", StartLine: 1, EndLine: 1})},
		{"lines backwards", codeQuote(sidequestion.QuoteFile{
			Path: "a.go", Side: sidequestion.SideOld, StartLine: 3, EndLine: 2,
		})},
		{"line zero", codeQuote(sidequestion.QuoteFile{Path: "a.go", Side: sidequestion.SideNew, EndLine: 2})},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if item, err := f.Ask(t.Context(), test.params); err == nil {
				t.Fatalf("accepted as %+v", item)
			}
		})
	}
	item, _ := f.ask(t, sidequestion.AskParams{SessionID: "s1", Question: "why?"})
	other := sidequestion.AskParams{SessionID: "s2", SideQuestionID: item.ID, Question: "why?"}
	if _, err := f.Ask(t.Context(), other); err == nil {
		t.Fatal("another chat followed up on the item")
	}
}
