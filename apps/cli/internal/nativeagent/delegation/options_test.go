package delegation

import (
	"slices"
	"testing"

	"yishan/apps/cli/internal/nativeagent/role"
)

func TestChildToolsAddsAskUserOnlyWhenSomeoneCanAnswer(t *testing.T) {
	limited := role.Role{Tools: []string{"read"}}
	if got := childTools(limited, true); !slices.Equal(got, []string{"read", "ask_user"}) {
		t.Fatalf("with a UI = %v", got)
	}
	if got := childTools(limited, false); !slices.Equal(got, []string{"read"}) {
		t.Fatalf("without a UI = %v", got)
	}
	if got := childTools(role.Role{}, true); got != nil {
		t.Fatalf("inherited tools = %v, want nil", got)
	}
	if limited.Tools[0] != "read" || len(limited.Tools) != 1 {
		t.Fatal("the role's tools changed")
	}
}
