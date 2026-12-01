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
