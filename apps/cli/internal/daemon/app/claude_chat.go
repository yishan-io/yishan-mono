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
// sandbox the user chose. turnEnded and afterTurn are told after each turn;
// either is nil when nothing needs to know.
func claudeChatLauncher(
	endpoint string, limits *sandbox.Service, turnEnded func(*claudestream.Session),
	afterTurn func(nativeagentsvc.ClaudeLaunch, *claudestream.Session),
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
			UI:         launch.UI, TurnEnded: turnTold(launch, turnEnded, afterTurn), Prepare: sandboxed.prepare,
			ReadOnly: launch.ReadOnly,
		})
	}
}

// turnTold tells both of a turn's end; nil when neither needs to know.
func turnTold(
	launch nativeagentsvc.ClaudeLaunch, turnEnded func(*claudestream.Session),
	afterTurn func(nativeagentsvc.ClaudeLaunch, *claudestream.Session),
) func(*claudestream.Session) {
	if turnEnded == nil && afterTurn == nil {
		return nil
	}
	return func(session *claudestream.Session) {
		if turnEnded != nil {
			turnEnded(session)
		}
		if afterTurn != nil {
			afterTurn(launch, session)
		}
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
