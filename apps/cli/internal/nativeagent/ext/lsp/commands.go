package lsp

import (
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
)

var batchFile = regexp.MustCompile(`(?i)\.(?:bat|cmd)$`)

// envLookup finds one variable in an environment map, ignoring case on Windows.
func envLookup(env map[string]string, name string) (string, bool) {
	if runtime.GOOS != "windows" {
		value, ok := env[name]
		return value, ok
	}
	for key, value := range env {
		if strings.EqualFold(key, name) {
			return value, true
		}
	}
	return "", false
}

// effectivePath is the PATH a server starts with: the server's own override,
// otherwise the process environment's.
func effectivePath(env map[string]string) string {
	if value, ok := envLookup(env, "PATH"); ok {
		return value
	}
	if runtime.GOOS == "windows" {
		for _, entry := range os.Environ() {
			if key, value, ok := strings.Cut(entry, "="); ok && strings.EqualFold(key, "PATH") {
				return value
			}
		}
		return ""
	}
	return os.Getenv("PATH")
}

// mergeEnv builds a child's environment: the process environment with the
// server's overrides applied (ignoring case on Windows).
func mergeEnv(overrides map[string]string) []string {
	environment := os.Environ()
	for key, value := range overrides {
		kept := environment[:0:0]
		for _, entry := range environment {
			name, _, _ := strings.Cut(entry, "=")
			if name == key || (runtime.GOOS == "windows" && strings.EqualFold(name, key)) {
				continue
			}
			kept = append(kept, entry)
		}
		environment = append(kept, key+"="+value)
	}
	return environment
}

// spawnCommand rewrites a Windows .bat or .cmd command into a cmd.exe
// invocation; any other command is returned unchanged.
func spawnCommand(command string, args []string) (string, []string) {
	if runtime.GOOS != "windows" || !batchFile.MatchString(command) {
		return command, args
	}
	shell := strings.TrimSpace(os.Getenv("ComSpec"))
	if shell == "" {
		shell = "cmd.exe"
	}
	return shell, append([]string{"/d", "/s", "/c", command}, args...)
}

// resolveExecutable finds a runnable file for the command: a path is checked
// directly (relative to cwd), a bare name is searched along pathValue. It
// returns "" when nothing runnable matches.
func resolveExecutable(command, cwd, pathValue string) string {
	suffixes := []string{""}
	if runtime.GOOS == "windows" {
		suffixes = []string{"", ".exe", ".cmd", ".bat"}
	}
	if strings.ContainsAny(command, `/\`) {
		path := command
		if !filepath.IsAbs(path) {
			path = filepath.Join(cwd, path)
		}
		return findRunnable(path, suffixes)
	}
	for _, directory := range strings.Split(pathValue, string(os.PathListSeparator)) {
		if directory == "" {
			directory = "."
		}
		if !filepath.IsAbs(directory) {
			directory = filepath.Join(cwd, directory)
		}
		if found := findRunnable(filepath.Join(directory, command), suffixes); found != "" {
			return found
		}
	}
	return ""
}

// findRunnable returns the first suffixed candidate that is a runnable file.
func findRunnable(path string, suffixes []string) string {
	for _, suffix := range suffixes {
		info, err := os.Stat(path + suffix)
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		if runtime.GOOS == "windows" || info.Mode().Perm()&0o111 != 0 {
			return path + suffix
		}
	}
	return ""
}

// isCommandAvailable reports whether a server command can be started.
func isCommandAvailable(command, cwd string, env map[string]string) bool {
	return resolveExecutable(command, cwd, effectivePath(env)) != ""
}
