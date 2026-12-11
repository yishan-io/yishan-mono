// Package env defines the environment passed to Yishan-managed child processes.
package env

import (
	"path/filepath"
	"runtime"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/shellenv"
)

const workspaceIDEnvKey = "YISHAN_WORKSPACE_ID"
const projectIDEnvKey = "YISHAN_PROJECT_ID"
const tabIDEnvKey = "YISHAN_TAB_ID"
const paneIDEnvKey = "YISHAN_PANE_ID"
const notifyScriptPathEnvKey = "YISHAN_NOTIFY_SCRIPT_PATH"

// ManagedBashRCFile returns the rcfile for an interactive Bash session.
func ManagedBashRCFile() string {
	yishanHome, err := config.HomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(yishanHome, "shell", "bash", "rcfile")
}

// SessionContext holds the identity of a managed child process.
type SessionContext struct {
	WorkspaceID string
	ProjectID   string
	TabID       string
	PaneID      string
}

// TerminalSession is a terminal's environment: its session identity and the
// daemon endpoint.
func TerminalSession(baseEnv []string, session SessionContext, endpoint string) []string {
	return OverrideDaemonWSEndpoint(resolveSessionIdentityEnv(baseEnv, session), endpoint)
}

func resolveSessionIdentityEnv(baseEnv []string, req SessionContext) []string {
	env := ObserverSession(baseEnv, req.WorkspaceID, req.TabID, req.PaneID)
	return shellenv.Upsert(env, projectIDEnvKey, req.ProjectID)
}

// ObserverSession injects the hook/notification session metadata used
// by Yishan-managed agent runtimes.
func ObserverSession(baseEnv []string, workspaceID string, tabID string, paneID string) []string {
	env := baseEnv
	env = upsertSessionEnv(env, workspaceIDEnvKey, workspaceID)
	env = upsertSessionEnv(env, tabIDEnvKey, tabID)
	env = upsertSessionEnv(env, paneIDEnvKey, paneID)
	if notifyPath, err := resolveNotifyScriptPath(); err == nil {
		env = shellenv.Upsert(env, notifyScriptPathEnvKey, notifyPath)
	}
	return env
}

func upsertSessionEnv(env []string, key string, value string) []string {
	if value == "" {
		return env
	}
	return shellenv.Upsert(env, key, value)
}

func resolveNotifyScriptPath() (string, error) {
	yishanHome, err := config.HomeDir()
	if err != nil {
		return "", err
	}
	notifyName := "notify.sh"
	if runtime.GOOS == "windows" {
		notifyName = "notify.ps1"
	}
	return filepath.Join(yishanHome, notifyName), nil
}

// CLIPathKey carries the path of the daemon's own yishan binary, so what its
// terminals run (the claude wrapper's status line, the memory hook) calls the
// CLI of the same build and Yishan home, not whichever yishan is on PATH.
// It is not YISHAN_CLI_PATH: the desktop reads that one as a manual override,
// so a dev desktop started from a Yishan terminal would run this daemon's
// binary instead of the branch's.
const CLIPathKey = "YISHAN_DAEMON_CLI_PATH"

// HookIngressURLKey carries the agent hook HTTP endpoint.
const HookIngressURLKey = "YISHAN_HOOK_INGRESS_URL"

// AutomationRunEnvKey is set to "1" in the agent process of an automation's
// run, so the tools it reaches (such as `yishan mcp`) can leave out what such
// a run must not do, like creating more automations.
const AutomationRunEnvKey = "YISHAN_AUTOMATION_RUN"

// AutomationRun clears the hook context so automation runs do not notify
// the desktop, and marks the process as an automation's run.
func AutomationRun(baseEnv []string, endpoint string) []string {
	return OverrideDaemonWSEndpoint(append(baseEnv,
		workspaceIDEnvKey+"=", tabIDEnvKey+"=", paneIDEnvKey+"=",
		HookIngressURLKey+"=", "YISHAN_OBSERVER_TOKEN=", AutomationRunEnvKey+"=1",
	), endpoint)
}

// WorkspaceHook adds the context for a workspace setup or post hook.
func WorkspaceHook(baseEnv []string, workspaceID, workspacePath, hookName string) []string {
	return append(baseEnv, workspaceIDEnvKey+"="+workspaceID,
		"YISHAN_WORKSPACE_PATH="+workspacePath, "YISHAN_HOOK_NAME="+hookName)
}
