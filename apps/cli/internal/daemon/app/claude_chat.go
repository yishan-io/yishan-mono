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
)

// errClaudeNotFound reports a Claude Code that is not installed.
var errClaudeNotFound = errors.New("Claude Code (claude) was not found on PATH") //nolint:staticcheck // product name

// claudeChatLauncher opens Claude Code chats (mode B). The session gets what
// the claude wrapper gives a Yishan terminal's Claude: the session identity
// for hooks and yishan mcp, the daemon endpoint and the contexts directory;
// it runs the real claude, so the wrapper reports nothing twice.
func claudeChatLauncher(endpoint string) nativeagentsvc.ClaudeLauncher {
	return func(ctx context.Context, launch nativeagentsvc.ClaudeLaunch) (*claudestream.Session, error) {
		binary, env, ok := realClaude()
		if !ok {
			return nil, errClaudeNotFound
		}
		env = agentenv.TerminalSession(env, agentenv.SessionContext{
			WorkspaceID: launch.WorkspaceID, ProjectID: launch.ProjectID, TabID: launch.TabID, PaneID: launch.PaneID,
		}, endpoint)
		cwd, sessionID := launch.CWD, launch.SessionID
		return claudestream.Open(ctx, claudestream.Options{
			SessionID: sessionID, CWD: cwd, Binary: binary, Env: env, ExtraArgs: contextsDirArgs(),
			Transcript: func() (string, error) { return transcript.ClaudeSessionPath(cwd, sessionID) },
			UI:         launch.UI,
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
