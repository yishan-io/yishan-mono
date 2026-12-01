package detect

import (
	"context"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"sync"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/platform/shellenv"
)

const managedBinDirEnvKey = "MANAGED_BIN_DIR"
const versionProbeTimeout = 2 * time.Second

// cursorAgentKind is the detection kind for the cursor binary. It stays distinct from
// agentkind.Cursor because the cursor binary reports itself differently to the hook system.
const cursorAgentKind = "cursor-agent"

var versionPattern = regexp.MustCompile(`\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?`)

// agentDetectionCacheTTL is how long a detection result is reused until a forced refresh.
var agentDetectionCacheTTL = time.Hour

var agentDetectionCache struct {
	mu        sync.Mutex
	expiresAt time.Time
	statuses  []AgentCLIDetectionStatus
}

// AgentCLIDetectionStatus captures one supported agent CLI detection result.
type AgentCLIDetectionStatus struct {
	AgentKind string `json:"agentKind"`
	Detected  bool   `json:"detected"`
	Version   string `json:"version,omitempty"`
}

// ListAgentCLIDetectionStatuses returns detection statuses for all supported desktop agent CLIs.
// It uses the cached result if available.
func ListAgentCLIDetectionStatuses() []AgentCLIDetectionStatus {
	return ListAgentCLIDetectionStatusesWithRefresh(false)
}

// ListAgentCLIDetectionStatusesWithRefresh returns detection statuses, optionally
// bypassing the cache when forceRefresh is true.
func ListAgentCLIDetectionStatusesWithRefresh(forceRefresh bool) []AgentCLIDetectionStatus {
	cache := &agentDetectionCache
	cache.mu.Lock()
	defer cache.mu.Unlock()

	if !forceRefresh && len(cache.statuses) > 0 && !time.Now().After(cache.expiresAt) {
		return append([]AgentCLIDetectionStatus(nil), cache.statuses...)
	}

	statuses := detectAgentCLIs(resolveDetectionEnv())
	cache.statuses = append([]AgentCLIDetectionStatus(nil), statuses...)
	cache.expiresAt = time.Now().Add(agentDetectionCacheTTL)
	return statuses
}

func resetAgentDetectionCacheForTest() {
	agentDetectionCache.mu.Lock()
	defer agentDetectionCache.mu.Unlock()
	agentDetectionCache.statuses = nil
}

// resolveDetectionEnv returns the process environment with the user's login-shell PATH merged in.
func resolveDetectionEnv() []string {
	return shellenv.ResolveEnvWithUserPath(os.Environ(), os.Getenv("SHELL"))
}

// detectAgentCLIs probes every supported agent CLI concurrently. PATH, PATHEXT and
// MANAGED_BIN_DIR are read from env, which is also the environment the probes run in.
func detectAgentCLIs(env []string) []AgentCLIDetectionStatus {
	statuses := make([]AgentCLIDetectionStatus, len(agentkind.All))
	var waitGroup sync.WaitGroup
	for index, kind := range agentkind.All {
		waitGroup.Go(func() { statuses[index] = detectAgentCLI(kind, env) })
	}
	waitGroup.Wait()
	return statuses
}

func detectAgentCLI(kind string, env []string) AgentCLIDetectionStatus {
	command := kind
	if kind == agentkind.Cursor {
		kind = cursorAgentKind
	}
	status := AgentCLIDetectionStatus{AgentKind: kind}

	managedBinDir := strings.TrimSpace(shellenv.EnvValueOrDefault(env, managedBinDirEnvKey, ""))
	binaryPath, ok := shellenv.FindExecutable(command, env, managedBinDir)
	if !ok {
		return status
	}

	version, unusableWrapper := detectAgentCLIVersion(kind, binaryPath, env, versionProbeTimeout)
	if unusableWrapper {
		return status
	}
	status.Detected = true
	status.Version = version
	return status
}

func detectAgentCLIVersion(
	agentKind string,
	binaryPath string,
	commandEnv []string,
	timeout time.Duration,
) (string, bool) {
	for _, args := range versionCommandArgsForAgent(agentKind) {
		output := readVersionCommandOutput(binaryPath, args, commandEnv, timeout)
		if output == "" {
			continue
		}

		if isManagedWrapperMissingRealOutput(output) {
			return "", true
		}

		firstLine := strings.TrimSpace(strings.Split(output, "\n")[0])
		if matched := versionPattern.FindString(firstLine); matched != "" {
			return matched, false
		}
		if matched := versionPattern.FindString(output); matched != "" {
			return matched, false
		}

		if firstLine != "" {
			return firstLine, false
		}
	}

	return "", false
}

func versionCommandArgsForAgent(agentKind string) [][]string {
	if agentKind == agentkind.Pi {
		return [][]string{{"--version"}, {}}
	}

	// Try the most common version flags first, then fall back to a bare
	// invocation for CLIs that print their version when run with no args.
	return [][]string{{"--version"}, {"version"}, {"-v"}, {}}
}

func isManagedWrapperMissingRealOutput(output string) bool {
	normalized := strings.ToLower(output)
	return strings.Contains(normalized, "wrapper: real") && strings.Contains(normalized, "not found in path")
}

func readVersionCommandOutput(binaryPath string, args []string, commandEnv []string, timeout time.Duration) string {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	command := exec.CommandContext(ctx, binaryPath, args...)
	if len(commandEnv) > 0 {
		command.Env = commandEnv
	}
	output, err := command.CombinedOutput()
	if err != nil && len(output) == 0 {
		return ""
	}

	return strings.TrimSpace(string(output))
}
