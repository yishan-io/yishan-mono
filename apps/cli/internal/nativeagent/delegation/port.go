package delegation

import (
	"context"

	"yishan/apps/cli/internal/nativeagent/ui"
)

// yieldingPort passes a child's questions to the user and gives up the run's
// scheduler slot while the question waits, so a run waiting for the user does
// not keep other runs waiting (see Slot.Yield for what a write run keeps).
type yieldingPort struct {
	inner ui.Port
	slot  *Slot
}

func (p *yieldingPort) Ask(ctx context.Context, questions ...ui.Question) ([]ui.Answer, error) {
	p.slot.Yield()
	answers, err := p.inner.Ask(ctx, questions...)
	p.slot.Resume()
	if waitErr := p.slot.Wait(ctx); waitErr != nil && err == nil {
		return nil, waitErr
	}
	return answers, err
}

func (p *yieldingPort) Notify(message string, level ui.Level) { p.inner.Notify(message, level) }
