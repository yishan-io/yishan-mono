package session

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/ui"
)

// fakePort records questions and notices and answers with answerFn.
type fakePort struct {
	mu       sync.Mutex
	asked    []ui.Question
	notices  []string
	answerFn func(context.Context, ui.Question) (ui.Answer, error)
}

func (p *fakePort) Ask(ctx context.Context, questions ...ui.Question) ([]ui.Answer, error) {
	p.mu.Lock()
	p.asked = append(p.asked, questions...)
	answerFn := p.answerFn
	p.mu.Unlock()
	answer, err := answerFn(ctx, questions[0])
	return []ui.Answer{answer}, err
}

func (p *fakePort) Notify(message string, level ui.Level) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.notices = append(p.notices, string(level)+": "+message)
}

func (p *fakePort) noticesSoFar() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return slices.Clone(p.notices)
}

func (p *fakePort) questions() []ui.Question {
	p.mu.Lock()
	defer p.mu.Unlock()
	return slices.Clone(p.asked)
}

func toolResultDetails(t *testing.T, s *Session) string {
	t.Helper()
	for _, message := range s.inner.Messages() {
		if message.ToolResult != nil {
			raw, err := json.Marshal(message.ToolResult.Details)
			mustNoErr(t, err)
			return fmt.Sprintf("%s | %v", raw, message.ToolResult.Content)
		}
	}
	t.Fatal("no tool result")
	return ""
}

func TestAskUserRoundTripsThroughThePort(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	port := &fakePort{answerFn: func(context.Context, ui.Question) (ui.Answer, error) {
		return ui.Answer{Selections: []string{"postgres"}}, nil
	}}
	recorder := &promptRecorder{}
	call := callTool(
		"ask_user",
		map[string]any{
			"question": "Which DB?",
			"context":  "for tests",
			"options":  []any{"sqlite", map[string]any{"title": "postgres", "description": "bigger"}},
		},
	)
	session, err := f.Open(
		t.Context(),
		OpenOptions{
			SessionID: "ask",
			CWD:       f.workspace(t, "ask"),
			Model:     f.fauxModel(t, 0, call, recorder.step()),
			UI:        port,
		},
	)
	mustNoErr(t, err)
	defer session.Stop()
	promptAndWait(t, session, "pick a database")

	asked := port.questions()
	if len(asked) != 1 || asked[0].Kind != ui.KindChoice || asked[0].Text != "Which DB?" ||
		asked[0].Options[1].Description != "bigger" ||
		!asked[0].AllowFreeform {
		t.Fatalf("asked = %+v", asked)
	}
	details := toolResultDetails(t, session)
	if !strings.Contains(details, `"response":{"kind":"selection","selections":["postgres"]}`) ||
		!strings.Contains(details, "User answered: postgres") {
		t.Fatalf("tool result = %s", details)
	}
	prompts := recorder.all()
	if len(prompts) != 1 || !strings.Contains(prompts[0], "- ask_user: Use ask_user when") ||
		!strings.Contains(prompts[0], "Do not use ask_user when the user has already given") {
		t.Fatal("the ask_user snippet and rules are missing from the system prompt")
	}
}

func TestSessionWithoutUIHasNoAskTool(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "no-ui", f.workspace(t, "no-ui"), f.fauxModel(t, 0, reply("ok")))
	defer session.Stop()
	if slices.Contains(session.inner.ActiveToolNames(), "ask_user") {
		t.Fatal("ask_user is active without a UI to ask through")
	}
}

func TestAbortReleasesAPendingQuestion(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	waiting, released := make(chan struct{}), make(chan error, 1)
	port := &fakePort{answerFn: func(ctx context.Context, _ ui.Question) (ui.Answer, error) {
		close(waiting)
		<-ctx.Done() // the user never answers
		released <- ctx.Err()
		return ui.Answer{}, ctx.Err()
	}}
	call := callTool("ask_user", map[string]any{"question": "Proceed?"})
	session, err := f.Open(
		t.Context(),
		OpenOptions{
			SessionID: "wait",
			CWD:       f.workspace(t, "wait"),
			Model:     f.fauxModel(t, 0, call, reply("unreached")),
			UI:        port,
		},
	)
	mustNoErr(t, err)
	defer session.Stop()
	_, err = session.Prompt(t.Context(), "ask me", PromptOptions{})
	mustNoErr(t, err)
	<-waiting
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	mustNoErr(t, session.Abort(ctx))
	select {
	case err := <-released:
		if err == nil {
			t.Fatal("the port's context did not end")
		}
	case <-time.After(time.Second):
		t.Fatal("abort did not release the pending question")
	}
}

// dialogTool exercises the SDK's own dialogs, which extensions use.
func dialogTool() extension.InlineExtension {
	return extension.NamedInlineExtension{Name: "dialogs", Factory: func(api extension.API) error {
		api.RegisterTool(extension.ToolDefinition{
			Name:        "dialogs",
			Label:       "dialogs",
			Description: "opens every dialog",
			Parameters:  json.RawMessage(`{"type":"object"}`),
			Execute: func(
				ctx context.Context, _ string, _ json.RawMessage, _ extension.AgentToolUpdateCallback,
			) (extension.AgentToolResult, error) {
				dialogs, err := extension.FromContext(ctx).UI()
				if err != nil {
					return extension.AgentToolResult{}, err
				}
				picked, _ := dialogs.Select(ctx, "Pick", []string{"x", "y"}, extension.ExtensionUIDialogOptions{})
				confirmed, _ := dialogs.Confirm(ctx, "Sure?", "really", extension.ExtensionUIDialogOptions{})
				typed, _ := dialogs.Input(ctx, "Name", "placeholder", extension.ExtensionUIDialogOptions{})
				dialogs.Notify("saved", "warning")
				return extension.AgentToolResult{
					Details: map[string]any{"picked": picked, "confirmed": confirmed, "typed": typed},
				}, nil
			},
		})
		return nil
	}}
}

func TestSDKDialogsReachThePort(t *testing.T) {
	f := newFixture(t, fixtureOptions{extensions: []extension.InlineExtension{dialogTool()}})
	port := &fakePort{answerFn: func(_ context.Context, question ui.Question) (ui.Answer, error) {
		switch question.Kind {
		case ui.KindChoice:
			return ui.Answer{Selections: []string{"y"}}, nil
		case ui.KindConfirm:
			return ui.Answer{Confirmed: true}, nil
		default:
			return ui.Answer{Text: "zhe"}, nil
		}
	}}
	session, err := f.Open(
		t.Context(),
		OpenOptions{
			SessionID: "dlg",
			CWD:       f.workspace(t, "dlg"),
			Model:     f.fauxModel(t, 0, callTool("dialogs", map[string]any{}), reply("done")),
			UI:        port,
		},
	)
	mustNoErr(t, err)
	defer session.Stop()
	promptAndWait(t, session, "open dialogs")

	if details := toolResultDetails(
		t,
		session,
	); !strings.Contains(
		details,
		`"confirmed":true,"picked":"y","typed":"zhe"`,
	) {
		t.Fatalf("dialog answers = %s", details)
	}
	kinds := []ui.Kind{}
	for _, question := range port.questions() {
		kinds = append(kinds, question.Kind)
	}
	if !slices.Equal(kinds, []ui.Kind{ui.KindChoice, ui.KindConfirm, ui.KindText}) {
		t.Fatalf("question kinds = %v", kinds)
	}
	if notices := port.noticesSoFar(); !slices.Equal(notices, []string{"warning: saved"}) {
		t.Fatalf("notices = %v", notices)
	}
}
