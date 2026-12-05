package shellenv

import (
	"bufio"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"yishan/apps/cli/internal/platform/config"
)

const ManagedRuntimeOrigZdotdirEnvKey = "YISHAN_ORIG_ZDOTDIR"
const loginShellPathTimeout = 10 * time.Second

func ResolveUserShell(shellEnv string) string {
	if resolved := strings.TrimSpace(shellEnv); resolved != "" {
		return resolved
	}

	if runtime.GOOS == "windows" {
		return "cmd.exe"
	}

	if runtime.GOOS == "darwin" {
		return "/bin/zsh"
	}

	for _, candidate := range []string{"/bin/bash", "/bin/sh"} {
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			return candidate
		}
	}

	return "/bin/sh"
}

func ResolveManagedRuntimeEnv(baseEnv []string, command string) []string {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return baseEnv
	}
	managedRootDir, err := config.HomeDir()
	if err != nil {
		return baseEnv
	}
	managedBinDir := filepath.Join(managedRootDir, "bin")
	env := Upsert(
		baseEnv,
		"PATH",
		prependPathValue(ValueOrDefault(baseEnv, "PATH", os.Getenv("PATH")), managedBinDir),
	)

	if filepath.Base(command) == "zsh" {
		managedZshDir := filepath.Join(managedRootDir, "shell", "zsh")
		origZdotdir := resolveOrigZdotdir(env, managedZshDir, homeDir)
		env = Upsert(env, ManagedRuntimeOrigZdotdirEnvKey, origZdotdir)
		env = Upsert(env, "ZDOTDIR", managedZshDir)
	}
	return env
}

func ResolveEnvWithUserPath(env []string, shellCommand string) []string {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		homeDir = ""
	}

	pathValues := []string{normalizePathValue(ValueOrDefault(env, "PATH", os.Getenv("PATH")), homeDir)}

	if runtime.GOOS != "windows" {
		if loginPath := resolveLoginShellPath(shellCommand); loginPath != "" {
			pathValues = append(pathValues, normalizePathValue(loginPath, homeDir))
		}
	}

	mergedPath := strings.Join(pathValues, string(os.PathListSeparator))
	withMergedPath := Upsert(env, "PATH", mergedPath)
	return EnsurePathHasExistingDirectories(withMergedPath, CommonUserBinDirectories())
}

func ResolveExecutablePathFromEnv(command string, env []string) string {
	if command == "" {
		return ""
	}

	homeDir, err := os.UserHomeDir()
	if err != nil {
		homeDir = ""
	}

	pathValue := normalizePathValue(ValueOrDefault(env, "PATH", ""), homeDir)
	if pathValue == "" {
		return ""
	}

	for dir := range strings.SplitSeq(pathValue, string(os.PathListSeparator)) {
		if dir == "" {
			continue
		}

		candidate := filepath.Join(dir, command)
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			if runtime.GOOS == "windows" || info.Mode().Perm()&0o111 != 0 {
				return candidate
			}
		}
	}

	return ""
}

func resolveLoginShellPath(shellCommand string) string {
	if sh, err := GetLoginShell(); err == nil {
		if loginPath := sh.Path(); loginPath != "" {
			return loginPath
		}
	}
	return readLoginShellPath(shellCommand, loginShellPathTimeout)
}

// zshWrapperMarker is the first line of the .zshenv of a Yishan zsh wrapper
// directory (agent/setup's zshenv.tmpl).
const zshWrapperMarker = "# Yishan zsh env wrapper"

// resolveOrigZdotdir returns the user's own ZDOTDIR, the one the wrapper
// sources. A wrapper directory is never it, this home's or another's (a dev
// daemon started from a terminal of the released app): sourcing it would make
// the wrapper source itself. Then the original that wrapper recorded is used,
// or the home directory.
func resolveOrigZdotdir(env []string, managedZshDir string, homeDir string) string {
	zdotdir := ValueOrDefault(env, "ZDOTDIR", "")
	if zdotdir != "" && zdotdir != managedZshDir && !isZshWrapperDir(zdotdir) {
		return zdotdir
	}
	if orig := ValueOrDefault(env, ManagedRuntimeOrigZdotdirEnvKey, ""); orig != "" && !isZshWrapperDir(orig) {
		return orig
	}
	return ValueOrDefault(env, "HOME", homeDir)
}

// isZshWrapperDir reports whether dir holds a Yishan zsh wrapper.
func isZshWrapperDir(dir string) bool {
	file, err := os.Open(filepath.Join(dir, ".zshenv"))
	if err != nil {
		return false
	}
	defer func() { _ = file.Close() }() // read-only
	firstLine, _ := bufio.NewReader(file).ReadString('\n')
	return strings.TrimSpace(firstLine) == zshWrapperMarker
}

// mergeEnvs returns a new env slice starting from base with override entries
// upserted on top. Values in override take precedence over base on conflict.
// Entries in override that contain no '=' are silently skipped.
func mergeEnvs(base, override []string) []string {
	merged := make([]string, len(base))
	copy(merged, base)
	for _, kv := range override {
		k, v, found := strings.Cut(kv, "=")
		if !found {
			continue
		}
		merged = Upsert(merged, k, v)
	}
	return merged
}

// MergeLoginShellEnv merges the login shell's full environment with daemonEnv,
// returning a combined slice where daemonEnv values take precedence. This
// ensures provider credentials exported in shell profiles (e.g. AWS_* for
// Amazon Bedrock) are available to subprocesses even when the daemon was
// launched from a GUI context with a minimal environment.
// On error or when the login shell env is empty, daemonEnv is returned as a
// fresh copy so the caller can safely mutate the result.
func MergeLoginShellEnv(daemonEnv []string) []string {
	sh, err := GetLoginShell()
	if err != nil {
		return append([]string(nil), daemonEnv...)
	}
	shellEnv := sh.FullEnv()
	if len(shellEnv) == 0 {
		return append([]string(nil), daemonEnv...)
	}
	return mergeEnvs(shellEnv, daemonEnv)
}
