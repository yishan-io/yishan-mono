package app

import (
	"context"
	"errors"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/agent/claudestream"
	agentenv "yishan/apps/cli/internal/agent/env"
	"yishan/apps/cli/internal/agent/transcript"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/sandbox"
)

// errClaudeNotFound reports a Claude Code that is not installed.
var errClaudeNotFound = errors.New("Claude Code (claude) was not found on PATH") //nolint:staticcheck // product name

// claudeChatLauncher opens Claude Code chats (mode B). The session gets what
// the claude wrapper gives a Yishan terminal's Claude: the session identity
// for hooks and yishan mcp, the daemon endpoint and the contexts directory;
// it runs the real claude, so the wrapper reports nothing twice, in the
// sandbox the user chose. turnEnded is
// told after each turn; nil when nothing needs to know. suggestions says
// whether Claude suggests the user's next prompt; nil means never.
func claudeChatLauncher(
	endpoint string, limits *sandbox.Service, turnEnded func(*claudestream.Session), suggestions func() bool,
) nativeagentsvc.ClaudeLauncher {
	return func(ctx context.Context, launch nativeagentsvc.ClaudeLaunch) (*claudestream.Session, error) {
		binary, env, ok := realClaude()
		if !ok {
			return nil, errClaudeNotFound
		}
		env = agentenv.TerminalSession(env, agentenv.SessionContext{
			WorkspaceID: launch.WorkspaceID, ProjectID: launch.ProjectID, TabID: launch.TabID, PaneID: launch.PaneID,
		}, endpoint)
		cwd, sessionID := launch.CWD, launch.SessionID
		sandboxed := claudeSandbox{
			service: limits, workspacePath: launch.WorkspacePath, env: env,
			owner: sandbox.Owner{
				Kind: sandbox.OwnerChat, SessionID: sessionID,
				WorkspaceID: launch.WorkspaceID, ProjectID: launch.ProjectID,
			},
		}
		return claudestream.Open(ctx, claudestream.Options{
			SessionID: sessionID, CWD: cwd, Binary: binary, Env: env, ExtraArgs: contextsDirArgs(),
			Transcript: func() (string, error) { return transcript.ClaudeSessionPath(cwd, sessionID) },
			UI:         launch.UI, TurnEnded: turnEnded, Prepare: sandboxed.prepare, ReadOnly: launch.ReadOnly,
			PromptSuggestions: suggestions,
		})
	}
}

// contextsDirArgs lets Claude read the task context documents, as the
// wrapper does.
func contextsDirArgs() []string {
	home, err := config.HomeDir()
	if err != nil {
		return nil
	}
	dir := filepath.Join(home, "contexts")
	if info, err := os.Stat(dir); err != nil || !info.IsDir() {
		return nil
	}
	return []string{"--add-dir=" + dir}
}
