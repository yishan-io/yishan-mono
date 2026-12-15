package claudestream

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/ui"
)

// scriptedPort answers questions in order, and dismisses a set it has too few
// answers for; with block set it waits for the ask's context instead.
type scriptedPort struct {
	mu        sync.Mutex
	answers   []ui.Answer
	block     bool
	questions []ui.Question
	requests  int        // how often Ask was called
	released  chan error // gets the cause of a blocked ask's end
}

func (p *scriptedPort) Ask(ctx context.Context, questions ...ui.Question) ([]ui.Answer, error) {
	p.mu.Lock()
	p.requests++
	p.questions = append(p.questions, questions...)
	if p.block {
		p.mu.Unlock()
		<-ctx.Done()
		p.released <- context.Cause(ctx)
		return nil, ctx.Err()
	}
	defer p.mu.Unlock()
	answers := make([]ui.Answer, len(questions))
	for i := range answers {
		answers[i].Cancelled = true
	}
	if len(p.answers) >= len(questions) {
		copy(answers, p.answers)
		p.answers = p.answers[len(questions):]
	}
	return answers, nil
}

func (p *scriptedPort) Notify(string, ui.Level) {}

func (p *scriptedPort) asked() []ui.Question {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]ui.Question(nil), p.questions...)
}

// recordedAsk is a fixture's can_use_tool and the answer that was sent.
type recordedAsk struct {
	request canUseTool
	answer  any
}

func loadAsk(t *testing.T, name string) recordedAsk {
	t.Helper()
	var out recordedAsk
	for _, l := range loadFixture(t, name).lines {
		var msg struct {
			Request  json.RawMessage `json:"request"`
			Response struct {
				Response json.RawMessage `json:"response"`
			} `json:"response"`
		}
		_ = json.Unmarshal(l.Msg, &msg)
		switch {
		case l.Dir == "recv" && bytes.Contains(msg.Request, []byte(`"can_use_tool"`)):
			_ = json.Unmarshal(msg.Request, &out.request)
		case l.Dir == "send" && out.request.ToolName != "" && out.answer == nil:
			_ = json.Unmarshal(msg.Response.Response, &out.answer)
		}
	}
	if out.request.ToolName == "" || out.answer == nil {
		t.Fatalf("%s has no can_use_tool with an answer", name)
	}
	return out
}

// sentAnswers reads the control responses the fake received.
func sentAnswers(t *testing.T, path string) []any {
	t.Helper()
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		t.Fatal(err)
	}
	var out []any
	for _, raw := range strings.Split(strings.TrimSpace(string(data)), "\n") {
		var msg struct {
			Response struct {
				Response any `json:"response"`
			} `json:"response"`
		}
		if err := json.Unmarshal([]byte(raw), &msg); err != nil {
			t.Fatalf("answer %q: %v", raw, err)
		}
		out = append(out, msg.Response.Response)
	}
	return out
}

func TestSession_permissionAskReachesTheUserAndDenies(t *testing.T) {
	recorded := loadAsk(t, "permission_denied")
	answers := filepath.Join(t.TempDir(), "answers")
	port := &scriptedPort{answers: []ui.Answer{{Selections: []string{optionDeny}}}}
	session, rec, _ := openFake(t, fakeSetup{fixture: "permission_denied", ui: port, answers: answers})
	if _, err := session.Prompt(context.Background(), "write out.txt", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	asked := port.asked()
	if len(asked) != 1 {
		t.Fatalf("asked %d questions, want 1", len(asked))
	}
	question := asked[0]
	if question.Text != "Allow Claude to use Bash?" || !question.AllowFreeform ||
		!strings.Contains(question.Context, "echo hi > out.txt") ||
		!strings.Contains(question.Context, "Path: /work/repo/out.txt") {
		t.Fatalf("question = %+v", question)
	}
	titles := []string{}
	for _, option := range question.Options {
		titles = append(titles, option.Title)
	}
	if !reflect.DeepEqual(titles, []string{optionAllow, optionAlwaysAllow, optionDeny}) {
		t.Fatalf("options = %q", titles)
	}
	if !strings.Contains(question.Options[1].Description, "Bash(echo hi *) (this project, just you)") {
		t.Fatalf("always allow = %q", question.Options[1].Description)
	}
	sent := sentAnswers(t, answers)
	if len(sent) != 1 || !reflect.DeepEqual(sent[0], recorded.answer) {
		t.Fatalf("sent %v, want the recorded %v", sent, recorded.answer)
	}
}

func TestSession_readOnlyOffersReadingToolsAndDeniesAsksUnasked(t *testing.T) {
	answers := filepath.Join(t.TempDir(), "answers")
	port := &scriptedPort{answers: []ui.Answer{{Selections: []string{optionAllow}}}}
	session, rec, argsFile := openFake(t, fakeSetup{
		fixture: "permission_denied", ui: port, answers: answers, readOnly: true,
	})
	args, _ := os.ReadFile(argsFile)
	want := "--tools Read,Grep,Glob,WebFetch,WebSearch,AskUserQuestion --strict-mcp-config"
	if !strings.Contains(string(args), want) {
		t.Fatalf("args = %s", args)
	}
	if _, err := session.Prompt(context.Background(), "write out.txt", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	if asked := port.asked(); len(asked) != 0 {
		t.Fatalf("asked the user %+v", asked)
	}
	sent := sentAnswers(t, answers)
	if len(sent) != 1 || !strings.Contains(fmt.Sprint(sent[0]), readOnlyMessage) {
		t.Fatalf("sent %v, want a read-only denial", sent)
	}
}

func TestSession_askUserQuestionSendsTheAnswers(t *testing.T) {
	recorded := loadAsk(t, "ask_user_question")
	answers := filepath.Join(t.TempDir(), "answers")
	port := &scriptedPort{answers: []ui.Answer{{Selections: []string{"Red"}}}}
	session, rec, _ := openFake(t, fakeSetup{fixture: "ask_user_question", ui: port, answers: answers})
	if _, err := session.Prompt(context.Background(), "ask me", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	asked := port.asked()
	if len(asked) != 1 || asked[0].Text != "Which color do you pick?" || asked[0].Context != "Color" ||
		len(asked[0].Options) != 2 || asked[0].Options[1].Description != "Pick blue" || asked[0].AllowMultiple {
		t.Fatalf("asked %+v", asked)
	}
	sent := sentAnswers(t, answers)
	if len(sent) != 1 || !reflect.DeepEqual(sent[0], recorded.answer) {
		t.Fatalf("sent %v, want the recorded %v", sent, recorded.answer)
	}
}

func TestSession_withdrawnAskSendsNoAnswer(t *testing.T) {
	dir := t.TempDir()
	fixture := filepath.Join(dir, "withdrawn.jsonl")
	lines := []string{
		`{"dir":"send","msg":{"type":"control_request","request_id":"r","request":{"subtype":"initialize"}}}`,
		`{"dir":"recv","msg":{"type":"control_response","response":{"subtype":"success","request_id":"r"}}}`,
		`{"dir":"send","msg":{"type":"user","message":{"role":"user","content":"go"}}}`,
		`{"dir":"recv","msg":{"type":"control_request","request_id":"c1","request":{"subtype":"can_use_tool",` +
			`"tool_name":"Bash","input":{"command":"ls"},"tool_use_id":"t1"}}}`,
		`{"dir":"recv","msg":{"type":"control_cancel_request","request_id":"c1"}}`,
	}
	if err := os.WriteFile(fixture, []byte(strings.Join(lines, "\n")), 0o600); err != nil {
		t.Fatal(err)
	}
	answers := filepath.Join(dir, "answers")
	port := &scriptedPort{block: true, released: make(chan error, 1)}
	session, _, _ := openFake(t, fakeSetup{fixturePath: fixture, ui: port, answers: answers})
	if _, err := session.Prompt(context.Background(), "go", nil); err != nil {
		t.Fatal(err)
	}
	if cause := <-port.released; cause != errWithdrawn {
		t.Fatalf("ask ended with %v, want withdrawn", cause)
	}
	waitFor(t, func() bool {
		session.mu.Lock()
		defer session.mu.Unlock()
		return len(session.asks) == 0
	})
	session.Stop() // the fake reads all input before it exits
	if sent := sentAnswers(t, answers); len(sent) != 0 {
		t.Fatalf("sent %v to a withdrawn ask", sent)
	}
}

func TestSession_setPermissionModeSwitchesAndRestartsInIt(t *testing.T) {
	session, rec, argsFile := openFake(t, fakeSetup{fixture: "set_model"})
	if _, err := session.SetPermissionMode(context.Background(), "bypassPermissions"); err == nil {
		t.Fatal("bypassPermissions was accepted")
	}
	mode, err := session.SetPermissionMode(context.Background(), "acceptEdits")
	if err != nil || mode != "acceptEdits" || session.State().PermissionMode != "acceptEdits" {
		t.Fatalf("set = %q, %v; state %+v", mode, err, session.State())
	}
	if kinds := eventKinds(rec.snapshot()); !strings.Contains(strings.Join(kinds, ","), "permission_mode acceptEdits") {
		t.Fatalf("events %q do not report the mode", kinds)
	}
	session.mu.Lock()
	first := session.proc
	session.opts.IdleTimeout = 10 * time.Millisecond
	session.startIdleLocked()
	session.mu.Unlock()
	<-first.done
	if _, err := session.Prompt(context.Background(), "hi", nil); err != nil {
		t.Fatal(err)
	}
	args, _ := os.ReadFile(argsFile)
	if !strings.Contains(string(args), "--permission-mode acceptEdits") {
		t.Fatalf("restart args = %s", args)
	}
}

func TestSetPermissionModeLocked_reportsChangesOnce(t *testing.T) {
	s := &Session{state: State{PermissionMode: DefaultPermissionMode}}
	if events := s.setPermissionModeLocked("default"); len(events) != 0 {
		t.Fatalf("unchanged mode reported %v", events)
	}
	if events := s.setPermissionModeLocked("plan"); len(events) != 1 {
		t.Fatalf("change reported %v", events)
	}
	if events := s.setPermissionModeLocked("plan"); len(events) != 0 {
		t.Fatalf("repeat reported %v", events)
	}
}

func TestPermissionReply(t *testing.T) {
	req := canUseTool{
		ToolName: "Bash", Input: json.RawMessage(`{"command":"ls"}`),
		PermissionSuggestions: json.RawMessage(`[{"type":"addRules","destination":"session"}]`),
	}
	suppressed := req
	suppressed.SuppressAlwaysAllowRule = true
	cases := []struct {
		name   string
		req    canUseTool
		answer ui.Answer
		want   string
	}{
		{"allow", req, ui.Answer{Selections: []string{optionAllow}},
			`{"behavior":"allow","updatedInput":{"command":"ls"}}`},
		{"always allow", req, ui.Answer{Selections: []string{optionAlwaysAllow}},
			`{"behavior":"allow","updatedInput":{"command":"ls"},` +
				`"updatedPermissions":[{"type":"addRules","destination":"session"}]}`},
		{"always allow suppressed", suppressed, ui.Answer{Selections: []string{optionAlwaysAllow}},
			`{"behavior":"allow","updatedInput":{"command":"ls"}}`},
		{"deny", req, ui.Answer{Selections: []string{optionDeny}},
			`{"behavior":"deny","message":"The user denied this action."}`},
		{"typed answer denies", req, ui.Answer{Text: " use rg "},
			`{"behavior":"deny","message":"The user denied this action. The user said: use rg"}`},
		{"dismissed", req, ui.Answer{Cancelled: true},
			`{"behavior":"deny","message":"` + dismissedMessage + `"}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, _ := json.Marshal(permissionReply(tc.req, tc.answer))
			if string(got) != tc.want {
				t.Fatalf("reply = %s\nwant    %s", got, tc.want)
			}
		})
	}
	if len(permissionQuestion(suppressed).Options) != 2 {
		t.Fatal("a suppressed always-allow rule is still offered")
	}
}

func TestAnswerQuestions_multipleQuestions(t *testing.T) {
	req := canUseTool{ToolName: askUserQuestionTool, RequiresUserInteraction: true, Input: json.RawMessage(
		`{"questions":[{"question":"Which?","header":"H","options":[{"label":"A"},{"label":"B"}],` +
			`"multiSelect":true},{"question":"Name?","options":[]}],"extra":1}`)}
	port := &scriptedPort{answers: []ui.Answer{{Selections: []string{"A", "B"}}, {Text: "mine"}}}
	got, _ := json.Marshal(answerToolUse(context.Background(), port, req))
	want := `{"behavior":"allow","updatedInput":{"answers":{"Name?":"mine","Which?":"A, B"},"extra":1,` +
		`"questions":[{"question":"Which?","header":"H","options":[{"label":"A"},{"label":"B"}],` +
		`"multiSelect":true},{"question":"Name?","options":[]}]}}`
	if string(got) != want {
		t.Fatalf("reply = %s\nwant    %s", got, want)
	}
	asked := port.asked()
	if port.requests != 1 || !asked[0].AllowMultiple || asked[1].Kind != ui.KindText {
		t.Fatalf("asked %+v", asked)
	}
	declined := &scriptedPort{}
	got, _ = json.Marshal(answerToolUse(context.Background(), declined, req))
	if !strings.Contains(string(got), declinedMessage) {
		t.Fatalf("declined reply = %s", got)
	}
}

func TestAnswerToolUse_releasedAskIsDeniedUnlessWithdrawn(t *testing.T) {
	set := canUseTool{ToolName: askUserQuestionTool, RequiresUserInteraction: true, Input: json.RawMessage(
		`{"questions":[{"question":"One?","options":[]},{"question":"Two?","options":[]}]}`)}
	for _, req := range []canUseTool{{ToolName: "Bash", Input: json.RawMessage(`{}`)}, set} {
		checkReleasedAsk(t, req)
	}
}

func checkReleasedAsk(t *testing.T, req canUseTool) {
	t.Helper()
	for cause, want := range map[error]bool{errReleased: true, errWithdrawn: false} {
		ctx, cancel := context.WithCancelCause(context.Background())
		cancel(cause)
		port := &scriptedPort{block: true, released: make(chan error, 1)}
		reply := answerToolUse(ctx, port, req)
		if (reply != nil) != want {
			t.Fatalf("%v: reply = %v", cause, reply)
		}
	}
	if reply := answerToolUse(context.Background(), nil, req); reply["behavior"] != "deny" {
		t.Fatalf("no port: reply = %v", reply)
	}
}

func TestSession_startsInTheUsersOwnMode(t *testing.T) {
	port := &scriptedPort{answers: []ui.Answer{{Selections: []string{optionDeny}}}}
	session, rec, argsFile := openFake(t, fakeSetup{fixture: "auto_mode", ui: port})
	args, _ := os.ReadFile(argsFile)
	if strings.Contains(string(args), "--permission-mode") {
		t.Fatalf("first start passed a mode: %s", args)
	}
	if mode := session.State().PermissionMode; mode != "auto" {
		t.Fatalf("started in %q, want the mode initialize reports", mode)
	}
	if _, err := session.Prompt(context.Background(), "git status, then git log", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	asked := port.asked()
	if len(asked) != 1 || !strings.Contains(asked[0].Context, "git log --oneline -1") {
		t.Fatalf("asked %+v, want only the git log the ask rule holds", asked)
	}
}

// writeInitFixture writes a fixture whose initialize reports mode, followed by
// the given lines.
func writeInitFixture(t *testing.T, mode string, more ...string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "init.jsonl")
	lines := append([]string{
		`{"dir":"send","msg":{"type":"control_request","request_id":"r","request":{"subtype":"initialize"}}}`,
		`{"dir":"recv","msg":{"type":"control_response","response":{"subtype":"success","request_id":"r",` +
			`"response":{"current_permission_mode":"` + mode + `"}}}}`,
	}, more...)
	if err := os.WriteFile(path, []byte(strings.Join(lines, "\n")), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestSession_neverStartsInBypassPermissions(t *testing.T) {
	fixture := writeInitFixture(t, "bypassPermissions",
		`{"dir":"send","msg":{"type":"control_request","request_id":"m","request":{"subtype":"set_permission_mode"}}}`,
		`{"dir":"recv","msg":{"type":"control_response","response":{"subtype":"success","request_id":"m",`+
			`"response":{"mode":"default"}}}}`,
	)
	session, _, _ := openFake(t, fakeSetup{fixturePath: fixture})
	if mode := session.State().PermissionMode; mode != DefaultPermissionMode {
		t.Fatalf("started in %q, want default", mode)
	}
}

func TestSession_startsInDefaultWhenClaudeReportsNoMode(t *testing.T) {
	session, _, _ := openFake(t, fakeSetup{fixturePath: writeInitFixture(t, "")})
	if mode := session.State().PermissionMode; mode != DefaultPermissionMode {
		t.Fatalf("started in %q, want default", mode)
	}
}
