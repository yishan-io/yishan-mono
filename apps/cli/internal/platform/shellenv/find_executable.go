package shellenv

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

const defaultPathExt = ".COM;.EXE;.BAT;.CMD"

// FindExecutable searches the PATH value in env for command and returns the
// first matching executable, skipping any directory listed in excludedDirs.
// On Windows the PATHEXT value in env (or a default list) supplies the
// extensions tried for commands without one.
func FindExecutable(command string, env []string, excludedDirs ...string) (string, bool) {
	pathValue := EnvValueOrDefault(env, "PATH", os.Getenv("PATH"))
	pathExt := EnvValueOrDefault(env, "PATHEXT", os.Getenv("PATHEXT"))
	return findExecutable(command, pathValue, pathExt, runtime.GOOS == "windows", excludedDirs)
}

func findExecutable(command, pathValue, pathExt string, isWindows bool, excludedDirs []string) (string, bool) {
	excluded := map[string]struct{}{}
	for _, dir := range excludedDirs {
		if strings.TrimSpace(dir) == "" {
			continue
		}
		excluded[absDir(dir)] = struct{}{}
	}
	extensions := executableExtensions(command, pathExt, isWindows)

	for segment := range strings.SplitSeq(pathValue, string(os.PathListSeparator)) {
		dir := strings.TrimSpace(segment)
		if dir == "" {
			continue
		}
		if _, skip := excluded[absDir(dir)]; skip {
			continue
		}
		for _, extension := range extensions {
			candidate := filepath.Join(dir, command) + extension
			if isExecutableFile(candidate, isWindows) {
				return candidate, true
			}
		}
	}
	return "", false
}

func executableExtensions(command, pathExt string, isWindows bool) []string {
	if !isWindows || filepath.Ext(command) != "" {
		return []string{""}
	}
	if strings.TrimSpace(pathExt) == "" {
		pathExt = defaultPathExt
	}

	var extensions []string
	for extension := range strings.SplitSeq(pathExt, ";") {
		if trimmed := strings.ToLower(strings.TrimSpace(extension)); trimmed != "" {
			extensions = append(extensions, trimmed)
		}
	}
	if len(extensions) == 0 {
		return []string{""}
	}
	return extensions
}

func absDir(dir string) string {
	if abs, err := filepath.Abs(dir); err == nil {
		return abs
	}
	return filepath.Clean(dir)
}

func isExecutableFile(path string, isWindows bool) bool {
	info, err := os.Stat(path)
	if err != nil || info.IsDir() {
		return false
	}
	return isWindows || info.Mode().Perm()&0o111 != 0
}
