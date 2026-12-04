package lsp

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// resolveRoot validates a workspace root directory; it defaults to cwd, and a
// relative root is taken relative to cwd.
func resolveRoot(root, cwd string) (string, error) {
	root = strings.TrimSpace(root)
	if root == "" {
		root = cwd
	}
	if !filepath.IsAbs(root) {
		root = filepath.Join(cwd, root)
	}
	resolved := filepath.Clean(root)
	info, err := os.Stat(resolved)
	if errors.Is(err, os.ErrNotExist) {
		return "", modelError("Workspace root does not exist: %s", resolved)
	}
	if err != nil {
		return "", fmt.Errorf("stat workspace root: %w", err)
	}
	if !info.IsDir() {
		return "", modelError("Expected workspace root to be a directory: %s", resolved)
	}
	return resolved, nil
}

// fileURI converts an absolute path to a file:// URI.
func fileURI(path string) string {
	slashed := filepath.ToSlash(path)
	if !strings.HasPrefix(slashed, "/") {
		slashed = "/" + slashed
	}
	return (&url.URL{Scheme: "file", Path: slashed}).String()
}

// directoryURI converts a directory to a file:// URI with a trailing separator.
func directoryURI(directory string) string {
	if !strings.HasSuffix(directory, string(os.PathSeparator)) {
		directory += string(os.PathSeparator)
	}
	return fileURI(directory)
}

// resolveSingleFile resolves a file inside the workspace root and checks that
// it exists and that the server supports it.
func resolveSingleFile(server resolvedServer, root, filePath string) (string, error) {
	resolved, err := resolveInsideRoot(root, filePath, "File path")
	if err != nil {
		return "", err
	}
	info, err := os.Stat(resolved)
	if err != nil {
		return "", fmt.Errorf("%s file does not exist: %s", server.name, resolved)
	}
	if !info.Mode().IsRegular() {
		return "", modelError("Expected a file: %s", resolved)
	}
	if !server.isSupportedFile(resolved) {
		return "", modelError("Expected a %s supported file: %s", server.name, resolved)
	}
	return resolved, nil
}

// walkState carries one discovery run.
type walkState struct {
	server   resolvedServer
	realRoot string
	limit    int
	files    []string
	seen     map[string]bool
	visited  map[string]bool
}

// discoverSupportedFiles finds the server's files under the requested paths
// (default: the root), up to limit, skipping the server's skip directories
// below the requested paths. Symlink cycles are avoided by tracking real paths.
func discoverSupportedFiles(server resolvedServer, root string, requested []string, limit int) ([]string, error) {
	realRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return nil, fmt.Errorf("resolve workspace root: %w", err)
	}
	state := &walkState{
		server: server, realRoot: realRoot, limit: max(1, limit),
		seen: map[string]bool{}, visited: map[string]bool{},
	}
	inputs := requested
	if len(inputs) == 0 {
		inputs = []string{root}
	}
	for _, input := range inputs {
		target, err := resolveInsideRoot(root, input, "Requested path")
		if err != nil {
			return nil, err
		}
		real, err := filepath.EvalSymlinks(target)
		if err != nil {
			return nil, modelError("Requested path does not exist: %s", target)
		}
		if !isInside(realRoot, real) {
			return nil, modelError("Requested path resolves outside workspace root: %s", target)
		}
		state.walk(target)
		if len(state.files) >= state.limit {
			break
		}
	}
	return state.files, nil
}

// walk collects supported files below one path until the limit is reached.
func (s *walkState) walk(target string) {
	if len(s.files) >= s.limit {
		return
	}
	real, err := filepath.EvalSymlinks(target)
	if err != nil || !isInside(s.realRoot, real) {
		return
	}
	info, err := os.Stat(target)
	if err != nil {
		return
	}
	if info.Mode().IsRegular() {
		if s.server.isSupportedFile(target) && !s.seen[target] {
			s.seen[target] = true
			s.files = append(s.files, target)
		}
		return
	}
	if !info.IsDir() || s.visited[real] {
		return
	}
	s.visited[real] = true
	s.walkEntries(target)
}

func (s *walkState) walkEntries(directory string) {
	entries, err := os.ReadDir(directory)
	if err != nil {
		return
	}
	sort.SliceStable(entries, func(i, j int) bool { return localeLess(entries[i].Name(), entries[j].Name()) })
	for _, entry := range entries {
		if len(s.files) >= s.limit {
			return
		}
		isDirOrLink := entry.IsDir() || entry.Type()&os.ModeSymlink != 0
		if isDirOrLink && s.server.skipDirs[entry.Name()] {
			continue
		}
		s.walk(filepath.Join(directory, entry.Name()))
	}
}

// localeLess approximates JavaScript's localeCompare for file names: case is
// ignored first, and a lower-case letter sorts before its upper-case twin.
func localeLess(left, right string) bool {
	foldedLeft, foldedRight := strings.ToLower(left), strings.ToLower(right)
	if foldedLeft != foldedRight {
		return foldedLeft < foldedRight
	}
	return left > right
}

// resolveInsideRoot resolves an input path against the root, rejecting paths
// that escape it (also through symlinks).
func resolveInsideRoot(root, input, label string) (string, error) {
	resolved := input
	if !filepath.IsAbs(resolved) {
		resolved = filepath.Join(root, resolved)
	}
	resolved = filepath.Clean(resolved)
	realRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return "", fmt.Errorf("resolve workspace root: %w", err)
	}
	lexicallyInside := isInside(root, resolved)
	if realResolved, err := filepath.EvalSymlinks(resolved); err == nil {
		if !isInside(realRoot, realResolved) {
			return "", fmt.Errorf("%s resolves outside workspace root: %s", label, resolved)
		}
		if lexicallyInside {
			return resolved, nil
		}
		relative, _ := filepath.Rel(realRoot, realResolved)
		return filepath.Join(root, relative), nil
	}
	if !lexicallyInside && !isInside(realRoot, resolved) {
		return "", fmt.Errorf("%s escapes workspace root: %s", label, resolved)
	}
	return resolved, nil
}

// isInside reports whether child is parent or lies below it.
func isInside(parent, child string) bool {
	relative, err := filepath.Rel(parent, child)
	if err != nil {
		return false
	}
	return relative == "." || (relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator)) &&
		!filepath.IsAbs(relative))
}
