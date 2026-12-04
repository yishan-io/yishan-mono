package codegraph

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
)

const (
	// maxResultBytes and maxResultLines bound a result as pi's truncateHead does.
	maxResultBytes = 50 * 1024
	maxResultLines = 2000
)

var noFilesMatched = regexp.MustCompile(`(?i)\bno files? (?:matched|found matching)\b`)

func (t tool) run(
	ctx context.Context,
	caller Caller,
	cwd string,
	raw json.RawMessage,
) (extension.AgentToolResult, error) {
	var input map[string]any
	if err := json.Unmarshal(raw, &input); err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("%s: decode params: %w", t.name, err)
	}
	projectPath, err := projectDirectory(input["projectPath"], cwd)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	delete(input, "projectPath")
	for name, value := range t.defaults {
		if _, ok := input[name]; !ok {
			input[name] = value
		}
	}
	text, err := caller.Call(ctx, projectPath, t.name, input)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if t.name == "codegraph_files" {
		text = relativeFiles(text, projectPath, input)
	}
	return bounded(text)
}

// projectDirectory is the requested project, or cwd, as an existing absolute directory.
func projectDirectory(requested any, cwd string) (string, error) {
	path := cwd
	if requested, ok := requested.(string); ok && strings.TrimSpace(requested) != "" {
		path = strings.TrimSpace(requested)
	}
	path = filepath.Clean(path)
	if !filepath.IsAbs(path) {
		return "", fmt.Errorf("CodeGraph project path must be absolute: %s", path)
	}
	if info, err := os.Stat(path); err != nil || !info.IsDir() {
		return "", fmt.Errorf("CodeGraph project path must be an accessible directory: %s", path)
	}
	return path, nil
}

// relativeFiles makes listed paths inside the project relative to it, and
// hints at a broader filter when a filtered listing matched nothing.
func relativeFiles(text, projectPath string, input map[string]any) string {
	lines := strings.Split(text, "\n")
	for i, line := range lines {
		if !filepath.IsAbs(line) {
			continue
		}
		if relative, err := filepath.Rel(projectPath, line); err == nil && relative != ".." &&
			!strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
			lines[i] = filepath.ToSlash(relative)
		}
	}
	text = strings.Join(lines, "\n")
	_, hasPath := input["path"].(string)
	_, hasPattern := input["pattern"].(string)
	if (hasPath || hasPattern) && noFilesMatched.MatchString(text) {
		text += "\n[No files matched the supplied filter. Try a broader path or pattern.]"
	}
	return text
}

// bounded keeps a long result's head and saves the whole of it to a private
// temporary file the model can read.
func bounded(text string) (extension.AgentToolResult, error) {
	head, truncated := truncateHead(text)
	if !truncated {
		return textResult(text, nil), nil
	}
	dir, err := os.MkdirTemp("", "ys-codegraph-")
	if err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("save the full CodeGraph output: %w", err)
	}
	fullPath := filepath.Join(dir, "output.txt")
	if err := os.WriteFile(fullPath, []byte(text), 0o600); err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("save the full CodeGraph output: %w", err)
	}
	details := map[string]any{"truncation": map[string]any{"truncated": true}, "fullOutputPath": fullPath}
	return textResult(head+"\n\n[Output truncated. Full output: "+fullPath+"]", details), nil
}

func truncateHead(text string) (string, bool) {
	lines := strings.SplitAfter(text, "\n")
	var head strings.Builder
	for i, line := range lines {
		if i >= maxResultLines || head.Len()+len(line) > maxResultBytes {
			return strings.TrimRight(head.String(), "\n"), true
		}
		head.WriteString(line)
	}
	return text, false
}

func textResult(text string, details map[string]any) extension.AgentToolResult {
	result := extension.AgentToolResult{Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}}}
	if details != nil {
		result.Details = details
	}
	return result
}
