package session

import (
	"fmt"
	"time"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding"
)

// DefaultStopGrace is how long Stop waits for a run to settle after
// cancelling it before closing the session forcibly.
const DefaultStopGrace = 3 * time.Second

func buildModel(ref ModelRef, services *coding.AgentSessionServices) (*ai.Model, error) {
	model, err := coding.BuildModel(ref.Provider+"/"+ref.ID, services)
	if err != nil {
		return nil, fmt.Errorf("build model %s/%s: %w", ref.Provider, ref.ID, err)
	}
	return model, nil
}

// defaultModel builds Deps.DefaultModel for a new session, or returns nil, so
// the agent settings choose, when there is none or the runtime does not know
// it. A known default whose provider is signed out is still used: the first
// prompt says so, instead of a different model answering.
func defaultModel(deps Deps, services *coding.AgentSessionServices) *ai.Model {
	if deps.DefaultModel == nil {
		return nil
	}
	ref := deps.DefaultModel()
	if ref.Provider == "" || ref.ID == "" {
		return nil
	}
	model, err := buildModel(ref, services)
	if err != nil {
		return nil
	}
	return model
}
