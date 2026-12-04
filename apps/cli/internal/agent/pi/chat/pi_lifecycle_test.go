package chat

import (
	"reflect"
	"testing"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

func TestBuildPiStartArgsDefaultModel(t *testing.T) {
	tests := []struct {
		name string
		req  rpc.PiStartParams
		tail []string
	}{
		{name: "native default", tail: []string{"--session-id", "session"}},
		{
			name: "explicit preference",
			req:  rpc.PiStartParams{Provider: "openrouter", ModelID: "anthropic/claude-sonnet-4"},
			tail: []string{
				"--session-id",
				"session",
				"--provider",
				"openrouter",
				"--model",
				"anthropic/claude-sonnet-4",
			},
		},
		{
			name: "resume ignores preference",
			req:  rpc.PiStartParams{Resume: true, Provider: "openai", ModelID: "gpt-5"},
			tail: []string{"--session", "session"},
		},
		{
			name: "incomplete preference",
			req:  rpc.PiStartParams{Provider: "openai"},
			tail: []string{"--session-id", "session"},
		},
		{name: "model only", req: rpc.PiStartParams{ModelID: "gpt-5"}, tail: []string{"--session-id", "session"}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			test.req.SessionID, test.req.TabID = "session", "tab"
			want := append([]string{"--mode", "rpc", "--name", "tab", "--approve"}, test.tail...)
			if got := buildPiStartArgs(test.req); !reflect.DeepEqual(got, want) {
				t.Fatalf("args = %q, want %q", got, want)
			}
		})
	}
}

func TestBuildPiStartExtraEnv_InjectsNotificationSessionEnv(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	extraEnv, err := buildPiStartExtraEnv(rpc.PiStartParams{
		TabID:       "tab-2",
		WorkspaceID: "workspace-2",
		PaneID:      "pane-2",
	}, workspace.Workspace{ProjectID: "project-2", OrgID: "org-2"}, "")
	if err != nil {
		t.Fatalf("buildPiStartExtraEnv: %v", err)
	}

	assertPiStartObserverEnv(t, extraEnv, "workspace-2", "tab-2", "pane-2", homeDir)
	assertEnvValue(t, extraEnv, "YISHAN_PROJECT_ID", "project-2")
	assertEnvValue(t, extraEnv, "YISHAN_ORG_ID", "org-2")
}

func TestBuildPiStartExtraEnv_FallsBackToPaneIDFromTabID(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	extraEnv, err := buildPiStartExtraEnv(rpc.PiStartParams{
		TabID:       "tab-3",
		WorkspaceID: "workspace-3",
	}, workspace.Workspace{ProjectID: "project-3", OrgID: "org-3"}, "")
	if err != nil {
		t.Fatalf("buildPiStartExtraEnv: %v", err)
	}

	assertPiStartObserverEnv(t, extraEnv, "workspace-3", "tab-3", "pane-tab-3", homeDir)
	assertEnvValue(t, extraEnv, "YISHAN_PROJECT_ID", "project-3")
	assertEnvValue(t, extraEnv, "YISHAN_ORG_ID", "org-3")
}

func TestBuildPiStartExtraEnv_OverridesAndClearsDaemonEndpoint(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")
	req := rpc.PiStartParams{TabID: "tab", WorkspaceID: "workspace", PaneID: "pane"}
	workspaceInfo := workspace.Workspace{ProjectID: "project", OrgID: "org"}

	env, err := buildPiStartExtraEnv(req, workspaceInfo, "ws://127.0.0.1:4312/ws")
	if err != nil {
		t.Fatalf("buildPiStartExtraEnv: %v", err)
	}
	assertEnvValue(t, env, "YISHAN_DAEMON_WS_URL", "ws://127.0.0.1:4312/ws")

	env, err = buildPiStartExtraEnv(req, workspaceInfo, "")
	if err != nil {
		t.Fatalf("buildPiStartExtraEnv: %v", err)
	}
	assertEnvValue(t, env, "YISHAN_DAEMON_WS_URL", "")
}
