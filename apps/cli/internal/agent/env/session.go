// Package env defines the environment passed to Yishan-managed child processes.
package env

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"yishan/apps/cli/internal/agent/pi/home"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/shellenv"
)

const workspaceIDEnvKey = "YISHAN_WORKSPACE_ID"
const projectIDEnvKey = "YISHAN_PROJECT_ID"
const orgIDEnvKey = "YISHAN_ORG_ID"
const tabIDEnvKey = "YISHAN_TAB_ID"
const paneIDEnvKey = "YISHAN_PANE_ID"
const notifyScriptPathEnvKey = "YISHAN_NOTIFY_SCRIPT_PATH"

// ManagedBashRCFile returns the rcfile for an interactive Bash session.
func ManagedBashRCFile() string {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(homeDir, shellenv.ManagedRuntimeRootDirName, "shell", "bash", "rcfile")
}

// SessionContext holds the identity of a managed child process.
type SessionContext struct {
	WorkspaceID string
	ProjectID   string
	OrgID       string
	TabID       string
	PaneID      string
}

// TerminalSessionEnv keeps session identity even if the managed Pi path is unavailable.
func TerminalSessionEnv(baseEnv []string, session SessionContext, endpoint string) []string {
	env, err := ResolveSessionMetadataEnv(baseEnv, session)
	if err != nil {
		env = resolveSessionIdentityEnv(baseEnv, session)
	}
	return OverrideDaemonWSEndpointEnv(env, endpoint)
}

// ResolveSessionMetadataEnv injects identity and managed Pi-agent metadata for
// a daemon-owned session environment.
func ResolveSessionMetadataEnv(baseEnv []string, req SessionContext) ([]string, error) {
	env := resolveSessionIdentityEnv(baseEnv, req)
	piAgentDir, err := home.ManagedPiAgentDir()
	if err != nil {
		return nil, fmt.Errorf("resolve managed pi agent dir: %w", err)
	}
	return shellenv.UpsertEnv(env, PiAgentDirEnvKey, piAgentDir), nil
}

func resolveSessionIdentityEnv(baseEnv []string, req SessionContext) []string {
	env := ResolveObserverSessionEnv(baseEnv, req.WorkspaceID, req.TabID, req.PaneID)
	env = shellenv.UpsertEnv(env, projectIDEnvKey, strings.TrimSpace(req.ProjectID))
	return shellenv.UpsertEnv(env, orgIDEnvKey, strings.TrimSpace(req.OrgID))
}

// ResolveObserverSessionEnv injects the hook/notification session metadata used
// by Yishan-managed agent runtimes.
func ResolveObserverSessionEnv(baseEnv []string, workspaceID string, tabID string, paneID string) []string {
	env := baseEnv
	env = upsertSessionEnv(env, workspaceIDEnvKey, workspaceID)
	env = upsertSessionEnv(env, tabIDEnvKey, tabID)
	env = upsertSessionEnv(env, paneIDEnvKey, paneID)
	if notifyPath, err := resolveNotifyScriptPath(); err == nil {
		env = shellenv.UpsertEnv(env, notifyScriptPathEnvKey, notifyPath)
	}
	return env
}

func upsertSessionEnv(env []string, key string, value string) []string {
	trimmedValue := strings.TrimSpace(value)
	if trimmedValue == "" {
		return env
	}
	return shellenv.UpsertEnv(env, key, trimmedValue)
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

// HookIngressURLEnvKey carries the agent hook HTTP endpoint.
const HookIngressURLEnvKey = "YISHAN_HOOK_INGRESS_URL"

// ScheduledJobEnv clears the hook context so scheduled jobs do not notify the desktop.
func ScheduledJobEnv(baseEnv []string, endpoint string) []string {
	return OverrideDaemonWSEndpointEnv(append(baseEnv,
		workspaceIDEnvKey+"=", tabIDEnvKey+"=", paneIDEnvKey+"=",
		HookIngressURLEnvKey+"=", "YISHAN_OBSERVER_TOKEN=",
	), endpoint)
}

// WorkspaceHookEnv adds the context for a workspace setup or post hook.
func WorkspaceHookEnv(baseEnv []string, workspaceID, workspacePath, hookName string) []string {
	return append(baseEnv, workspaceIDEnvKey+"="+workspaceID,
		"YISHAN_WORKSPACE_PATH="+workspacePath, "YISHAN_HOOK_NAME="+hookName)
}
