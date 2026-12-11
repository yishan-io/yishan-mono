package automationtool

import (
	"context"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

func bashCall(command string) extension.CustomToolCallEvent {
	return extension.CustomToolCallEvent{ToolName: "bash", Input: map[string]any{"command": command}}
}

func TestBlockCLIWrites_BlocksChangesAndAllowsReads(t *testing.T) {
	cases := map[string]bool{
		"yishan automation create --name x":                      true,
		"cd /repo && yishan automations delete a1":               true,
		"/usr/local/bin/yishan-dev automation run a1 --event e1": true,
		"yishan automation list":                                 false,
		"yishan automation runs a1":                              false,
		"yishan task list":                                       false,
		"echo automation create":                                 false,
	}
	for command, blocked := range cases {
		result, err := blockCLIWrites(context.Background(), bashCall(command))
		if err != nil || result.Block != blocked {
			t.Fatalf("%q: block = %v (err %v), want %v", command, result.Block, err, blocked)
		}
	}
}

func TestBlockCLIWrites_IgnoresOtherTools(t *testing.T) {
	event := extension.CustomToolCallEvent{
		ToolName: "write", Input: map[string]any{"content": "yishan automation delete a1"},
	}
	if result, _ := blockCLIWrites(context.Background(), event); result.Block {
		t.Fatal("blocked a write call")
	}
}
