package home

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"yishan/apps/cli/internal/platform/shellenv"
)

// ResolveManagedBinary resolves one executable (pi, npx, ...) against the
// env's PATH, with a Windows PATHEXT fallback: ResolveExecutablePathFromEnv
// stats only the literal name and misses shim variants (pi.exe, npx.cmd), so
// the fallback probes the supplied managed environment rather than daemon PATH.
func ResolveManagedBinary(binary string, env []string) string {
	path := shellenv.ResolveExecutablePathFromEnv(binary, env)
	if path != "" || runtime.GOOS != "windows" {
		return path
	}
	return resolveManagedWindowsBinary(binary, env)
}

func resolveManagedWindowsBinary(binary string, env []string) string {
	pathValue := shellenv.EnvValueOrDefault(env, "PATH", "")
	pathExtensions := shellenv.EnvValueOrDefault(env, "PATHEXT", ".COM;.EXE;.BAT;.CMD")
	return ResolveManagedWindowsBinaryInPath(
		binary,
		pathValue,
		pathExtensions,
		string(os.PathListSeparator),
		isManagedBinaryFile,
	)
}

func isManagedBinaryFile(candidate string) bool {
	info, err := os.Stat(candidate)
	return err == nil && !info.IsDir()
}

func ResolveManagedWindowsBinaryInPath(
	binary, pathValue, pathExtensions, pathSeparator string,
	isFile func(string) bool,
) string {
	for _, candidate := range managedWindowsBinaryCandidates(binary, pathValue, pathExtensions, pathSeparator) {
		if isFile(candidate) {
			return candidate
		}
	}
	return ""
}

func managedWindowsBinaryCandidates(binary, pathValue, pathExtensions, pathSeparator string) []string {
	candidates := make([]string, 0)
	for directory := range strings.SplitSeq(pathValue, pathSeparator) {
		directory = strings.TrimSpace(directory)
		if directory == "" {
			continue
		}
		for extension := range strings.SplitSeq(pathExtensions, ";") {
			extension = strings.TrimSpace(extension)
			if extension != "" {
				candidates = append(candidates, filepath.Join(directory, binary+extension))
			}
		}
	}
	return candidates
}

// DefaultManagedPiEnvBase returns the login-shell environment with user PATH.
func DefaultManagedPiEnvBase() []string {
	base := shellenv.MergeLoginShellEnv(os.Environ())
	return shellenv.ResolveEnvWithUserPath(base, os.Getenv("SHELL"))
}

const PiAgentDirEnvKey = "PI_CODING_AGENT_DIR"

// WithManagedPi replaces inherited Pi home entries with the managed path.
func WithManagedPi(baseEnv []string) ([]string, error) {
	piAgentDir, err := ManagedPiAgentDir()
	if err != nil {
		return nil, fmt.Errorf("resolve managed pi agent dir: %w", err)
	}
	// Drop any inherited PI_CODING_AGENT_DIR so the managed value wins
	// regardless of how the platform resolves duplicate env keys.
	filtered := baseEnv[:0:0]
	for _, entry := range baseEnv {
		if strings.HasPrefix(entry, PiAgentDirEnvKey+"=") {
			continue
		}
		filtered = append(filtered, entry)
	}
	return append(filtered, PiAgentDirEnvKey+"="+piAgentDir), nil
}
