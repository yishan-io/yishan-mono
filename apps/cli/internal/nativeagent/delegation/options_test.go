package delegation

import (
	"slices"
	"testing"

	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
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

func TestChildOptionsThinkingLevel(t *testing.T) {
	f := newAgentFixture(t)
	parentModel := f.fauxModel(t)
	parent := f.parent(t, parentModel)
	cases := []struct {
		name      string
		role      role.Role
		wantModel session.ModelRef
		wantLevel string
	}{
		{"neither follows the parent", role.Role{}, parentModel, "max"},
		{"model only takes the model's default", role.Role{Model: "cheap/small"},
			session.ModelRef{Provider: "cheap", ID: "small"}, ""},
		{"level only keeps the parent's model", role.Role{Thinking: "low"}, parentModel, "low"},
		{"both are the role's", role.Role{Model: "cheap/small", Thinking: "high"},
			session.ModelRef{Provider: "cheap", ID: "small"}, "high"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			run := &activeRun{
				req: request(parent, "r"), role: tc.role, start: start("r1"),
				parentModel: parentModel, parentThinking: "max",
			}
			got := childOptions(run, nil)
			if got.Model != tc.wantModel || got.ThinkingLevel != tc.wantLevel {
				t.Fatalf("model %v level %q, want %v %q", got.Model, got.ThinkingLevel, tc.wantModel, tc.wantLevel)
			}
		})
	}
}
