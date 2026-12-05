package delegation

import (
	"context"
	"errors"
	"fmt"
)

var (
	// ErrChildBusy is returned by Start for a continuation of a child that
	// another run works in now.
	ErrChildBusy = errors.New("ys delegation: the subagent is still at work")
	// ErrRoleMismatch is returned by Start for a continuation that names
	// another role than the run it continues.
	ErrRoleMismatch = errors.New("ys delegation: a continued subagent keeps its role")
)

// previousRun is the parent's recorded run that req continues: its child
// session gets the new task, with what it did before still in its context.
func (r *Runner) previousRun(ctx context.Context, req Request) (Run, error) {
	runs, err := Runs(ctx, req.Parent, r.Running)
	if err != nil {
		return Run{}, err
	}
	for _, run := range runs {
		if run.RunID != req.Continue {
			continue
		}
		if req.Role != "" && req.Role != run.Role {
			return Run{}, fmt.Errorf("%w: run %s is a %s subagent", ErrRoleMismatch, run.RunID, run.Role)
		}
		return run, nil
	}
	return Run{}, fmt.Errorf("%w: %s", ErrRunNotFound, req.Continue)
}
