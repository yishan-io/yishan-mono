package app

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/rpc/relay"
	"yishan/apps/cli/internal/rpc/relay/protocol"
)

func TestReceiveHookEvents_RejectsSourcesWithoutAHandler(t *testing.T) {
	status, reason, err := receiveHookEvents(nil)(context.Background(), relay.HookEvent{
		HookID: "hook-1", Source: protocol.HookSourceGitHub,
	})
	if err != nil || status != protocol.EventRejected || reason == "" {
		t.Fatalf("github event = %s (%q), %v; want rejected with a reason", status, reason, err)
	}
}
