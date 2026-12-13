package delegation

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/ui"
)

// answeringPort answers once it is told to, reporting each question.
type answeringPort struct {
	asked  chan struct{}
	answer chan ui.Answer
}

func (p *answeringPort) Ask(ctx context.Context, _ ...ui.Question) ([]ui.Answer, error) {
	p.asked <- struct{}{}
	select {
	case answer := <-p.answer:
		return []ui.Answer{answer}, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (*answeringPort) Notify(string, ui.Level) {}

func TestYieldingPortGivesUpAReadSlotWhileTheUserAnswers(t *testing.T) {
	s := NewScheduler(1)
	slot := s.Request(role.AccessRead, "/w")
	port := &yieldingPort{inner: &answeringPort{asked: make(chan struct{}), answer: make(chan ui.Answer)}, slot: slot}
	inner := port.inner.(*answeringPort)

	type asked struct {
		answer ui.Answer
		err    error
	}
	done := make(chan asked, 1)
	go func() {
		answer, err := ui.AskOne(t.Context(), port, ui.Question{Kind: ui.KindText, Text: "which?"})
		done <- asked{answer, err}
	}()
	<-inner.asked
	other := s.Request(role.AccessRead, "/w")
	granted(t, true, other)

	inner.answer <- ui.Answer{Text: "this one"}
	other.Release()
	got := <-done
	if got.err != nil || got.answer.Text != "this one" {
		t.Fatalf("Ask = %+v, %v", got.answer, got.err)
	}
	granted(t, true, slot)
}
