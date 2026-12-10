package terminal

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

func TestStart_RemoteClientMayOnlyStartTheShell(t *testing.T) {
	service := &Service{}
	remote := rpc.NewRemoteConnection(nil)
	for name, req := range map[string]StartRequest{
		"command": {WorkspaceID: "w1", Command: "rm"},
		"args":    {WorkspaceID: "w1", Args: []string{"-c", "id"}},
		"env":     {WorkspaceID: "w1", Env: []string{"PATH=/tmp"}},
	} {
		_, err := service.Start(context.Background(), remote, req)
		if got := rpc.MapError(err); got == nil || got.Code != rpc.CodeForbidden {
			t.Errorf("%s from a remote client: error = %#v, want forbidden", name, got)
		}
	}
}
