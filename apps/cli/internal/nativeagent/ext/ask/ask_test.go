package ask

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/nativeagent/ui"

	"yishan/apps/cli/internal/nativeagent/toolschema"
)

type scriptedPort struct {
	asked  []ui.Question
	answer ui.Answer
	err    error
}

func (p *scriptedPort) Ask(_ context.Context, questions ...ui.Question) ([]ui.Answer, error) {
	p.asked = append(p.asked, questions...)
	return []ui.Answer{p.answer}, p.err
}

func (p *scriptedPort) Notify(string, ui.Level) {}

func TestParseParamsNormalisesLikePiAsk(t *testing.T) {
	in, err := parseParams(
		json.RawMessage(
			`{"question":"  Which DB?  ","context":" ctx ","options":["  sqlite ","",{"title":" postgres ","description":" bigger "},{"description":"no title"},42]}`,
		),
	)
	if err != nil {
		t.Fatal(err)
	}
	want := []ui.Option{{Title: "sqlite"}, {Title: "postgres", Description: "bigger"}}
	if in.Question != "Which DB?" || in.Context != "ctx" || len(in.Options) != 2 || in.Options[0] != want[0] ||
		in.Options[1] != want[1] {
		t.Fatalf("params = %+v", in)
	}
	if !in.AllowFreeform || in.AllowMultiple {
		t.Fatalf("defaults = freeform %v multiple %v, want true and false", in.AllowFreeform, in.AllowMultiple)
	}
	if q := in.question(); q.Kind != ui.KindChoice || len(q.Options) != 2 {
		t.Fatalf("question = %+v", q)
	}
	if q := (params{Question: "Name?"}).question(); q.Kind != ui.KindText {
		t.Fatalf("question without options = %+v, want free text", q)
	}
}

func TestToResponseKeepsOnlyAllowedAnswers(t *testing.T) {
	choice := params{Question: "q", Options: []ui.Option{{Title: "a"}, {Title: "b"}}, AllowFreeform: true}
	cases := []struct {
		name   string
		in     params
		answer ui.Answer
		want   *response
	}{
		{
			"one selection",
			choice,
			ui.Answer{Selections: []string{"b"}},
			&response{Kind: "selection", Selections: []string{"b"}},
		},
		{
			"single choice keeps the first",
			choice,
			ui.Answer{Selections: []string{"a", "b"}},
			&response{Kind: "selection", Selections: []string{"a"}},
		},
		{"unknown titles dropped", choice, ui.Answer{Selections: []string{"z"}}, nil},
		{"free text", choice, ui.Answer{Text: " mine "}, &response{Kind: "freeform", Text: "mine"}},
		{"free text not allowed", params{Question: "q", Options: choice.Options}, ui.Answer{Text: "mine"}, nil},
		{"text question", params{Question: "q"}, ui.Answer{Text: "x"}, &response{Kind: "freeform", Text: "x"}},
		{"cancelled", choice, ui.Answer{Cancelled: true, Selections: []string{"a"}}, nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := toResponse(tc.in, tc.answer)
			gotJSON, _ := json.Marshal(got)
			wantJSON, _ := json.Marshal(tc.want)
			if string(gotJSON) != string(wantJSON) {
				t.Fatalf("response = %s, want %s", gotJSON, wantJSON)
			}
		})
	}
	multi := choice
	multi.AllowMultiple = true
	if got := toResponse(multi, ui.Answer{Selections: []string{"b", "a", "b"}}); len(got.Selections) != 2 {
		t.Fatalf("multi-select = %+v, want both titles once", got)
	}
}

// The desktop ask_user card reads pi-ask's AskResultDetails; the native tool
// must produce the same JSON.
func TestResultDetailsMatchPiAsk(t *testing.T) {
	in := params{
		Question: "Which DB?",
		Context:  "for tests",
		Options:  []ui.Option{{Title: "sqlite"}, {Title: "postgres", Description: "bigger"}},
	}
	result := resultFor(in, &response{Kind: "selection", Selections: []string{"postgres"}})
	got, _ := json.Marshal(result.Details)
	want := `{"question":"Which DB?","context":"for tests","options":[{"title":"sqlite"},{"title":"postgres","description":"bigger"}],"response":{"kind":"selection","selections":["postgres"]},"cancelled":false}`
	if string(got) != want {
		t.Fatalf("details = %s\nwant      %s", got, want)
	}
	if text := result.Content[0].(ai.TextContent).Text; text != "User answered: postgres" {
		t.Fatalf("content = %q", text)
	}
	cancelled := resultFor(in, nil)
	got, _ = json.Marshal(cancelled.Details)
	if want := `{"question":"Which DB?","context":"for tests","options":[{"title":"sqlite"},{"title":"postgres","description":"bigger"}],"response":null,"cancelled":true}`; string(
		got,
	) != want {
		t.Fatalf("cancelled details = %s", got)
	}
	if text := cancelled.Content[0].(ai.TextContent).Text; text != "ask_user cancelled" {
		t.Fatalf("cancelled content = %q", text)
	}
}

func TestExecuteReportsPortErrorsAndEmptyQuestions(t *testing.T) {
	port := &scriptedPort{err: errors.New("desktop gone")}
	if _, err := execute(t.Context(), port, json.RawMessage(`{"question":"q"}`)); !errors.Is(err, port.err) {
		t.Fatalf("err = %v, want the port error", err)
	}
	if _, err := execute(t.Context(), port, json.RawMessage(`{"question":"   "}`)); !errors.Is(err, ErrEmptyQuestion) {
		t.Fatalf("err = %v", err)
	}
	if len(port.asked) != 1 {
		t.Fatalf("asked %d times, want once (the empty question must not reach the user)", len(port.asked))
	}
}

func TestSchemaIsAskUsersOnly(t *testing.T) {
	if err := toolschema.Check(schemas, []string{ToolName}); err != nil {
		t.Fatal(err)
	}
}
