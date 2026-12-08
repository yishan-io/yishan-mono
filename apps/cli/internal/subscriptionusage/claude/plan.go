package claude

import (
	"context"
	"encoding/json"
	"time"
)

// authStatusTimeout bounds `claude auth status`, which answers from Claude
// Code's local state in a fraction of a second.
const authStatusTimeout = 10 * time.Second

// authStatusArgs asks Claude Code which subscription it is signed in with;
// it prints account details too, of which only the plan is read.
var authStatusArgs = []string{"auth", "status", "--json"}

type authStatus struct {
	SubscriptionType string `json:"subscriptionType"`
	PlanTier         string `json:"planTier"`
}

// plan is the subscription Claude Code is signed in with, such as max_5x or
// pro; empty when Claude Code does not say. The plan only labels the usage,
// so a failure costs nothing but the label.
func (p *usagePoller) plan(ctx context.Context, binary string, env []string) string {
	ctx, cancel := context.WithTimeout(ctx, authStatusTimeout)
	defer cancel()
	output, err := p.run(ctx, binary, authStatusArgs, env)
	if err != nil {
		return ""
	}
	var status authStatus
	if json.Unmarshal(output, &status) != nil {
		return ""
	}
	if status.PlanTier != "" {
		return status.PlanTier
	}
	return status.SubscriptionType
}
