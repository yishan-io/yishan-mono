// Package resource finds the resources a Yishan agent session loads from the
// file system: skills today, prompt templates and MCP servers later.
package resource

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/MichaelKinsy/PiG/coding"
	"github.com/rs/zerolog/log"
)

// SkillScope says whether a skill comes from the project or the user.
type SkillScope string

const (
	SkillScopeProject SkillScope = "project"
	SkillScopeUser    SkillScope = "user"
	// SkillScopeBuiltin is a skill built into the agent (package skills).
	SkillScopeBuiltin SkillScope = "builtin"
)

// BuiltinSkillsDir is where the built-in skills are installed in the agent home.
func BuiltinSkillsDir(agentDir string) string { return filepath.Join(agentDir, "builtin-skills") }

// SkillInfo is one skill a session in a cwd loads.
type SkillInfo struct {
	Name, Description, Path string
	Scope                   SkillScope
	// ModelInvocable is false for a skill only the user invokes (/skill:name).
	ModelInvocable bool
}

// skillDir is one directory skills are loaded from.
type skillDir struct {
	path  string
	scope SkillScope
}

// Finder locates resources. AgentDir is the agent home (~/.yishan/agent);
// UserHome holds ~/.agents and is the process's home directory when empty.
type Finder struct {
	AgentDir string
	UserHome string
}

// skillDirs lists, nearest first, the existing directories a session in cwd
// loads skills from: the project's .agents/skills from cwd up to its git root
// (the filesystem root outside a repository), then the user's and the
// built-in ones (userSkillDirs). A skill name found twice keeps the first, so
// a project skill overrides a user one and either overrides a built-in one.
func (f Finder) skillDirs(cwd string) []skillDir {
	var dirs []skillDir
	for dir := filepath.Clean(cwd); ; dir = filepath.Dir(dir) {
		dirs = append(dirs, skillDir{filepath.Join(dir, ".agents", "skills"), SkillScopeProject})
		if IsGitRoot(dir) || filepath.Dir(dir) == dir {
			break
		}
	}
	return existingDirs(append(dirs, f.userSkillDirs()...))
}

// userSkillDirs lists the directories every session loads skills from,
// wherever it runs: <agent home>/skills and ~/.agents/skills, then the
// built-in skills.
func (f Finder) userSkillDirs() []skillDir {
	dirs := []skillDir{{filepath.Join(f.AgentDir, "skills"), SkillScopeUser}}
	if home := f.userHome(); home != "" {
		dirs = append(dirs, skillDir{GlobalSkillsDir(home), SkillScopeUser})
	}
	return append(dirs, skillDir{BuiltinSkillsDir(f.AgentDir), SkillScopeBuiltin})
}

// GlobalSkillsDir is ~/.agents/skills under home: the skills every agent CLI
// shares, which the skills CLI (npx skills --global) manages.
func GlobalSkillsDir(home string) string { return filepath.Join(home, ".agents", "skills") }

// existingDirs keeps the directories that exist, each once.
func existingDirs(dirs []skillDir) []skillDir {
	existing := dirs[:0]
	seen := map[string]bool{}
	for _, dir := range dirs {
		if info, err := os.Stat(dir.path); err == nil && info.IsDir() && !seen[dir.path] {
			seen[dir.path] = true
			existing = append(existing, dir)
		}
	}
	return existing
}

// SkillPaths lists the skill directories a session in cwd loads, nearest first.
func (f Finder) SkillPaths(cwd string) []string {
	dirs := f.skillDirs(cwd)
	paths := make([]string, 0, len(dirs))
	for _, dir := range dirs {
		paths = append(paths, dir.path)
	}
	return paths
}

func (f Finder) userHome() string {
	if f.UserHome != "" {
		return f.UserHome
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return home
}

// IsGitRoot reports whether dir is the root of a git repository: it holds a
// .git directory, or the .git file of a worktree.
func IsGitRoot(dir string) bool {
	_, err := os.Stat(filepath.Join(dir, ".git"))
	return err == nil
}

// ListSkills lists the skills a session in cwd loads, as the session's own
// resource loader finds them.
func (f Finder) ListSkills(_ context.Context, cwd string) ([]SkillInfo, error) {
	return f.loadSkills(cwd, f.skillDirs(cwd))
}

// UserSkills lists the skills every session loads, wherever it runs: the
// user's and the built-in ones, without any project's.
func (f Finder) UserSkills(_ context.Context) ([]SkillInfo, error) {
	return f.loadSkills(f.AgentDir, existingDirs(f.userSkillDirs()))
}

func (f Finder) loadSkills(cwd string, dirs []skillDir) ([]SkillInfo, error) {
	paths := make([]string, 0, len(dirs))
	for _, dir := range dirs {
		paths = append(paths, dir.path)
	}
	loader := coding.NewDefaultResourceLoader(coding.DefaultResourceLoaderOptions{
		CWD: cwd, AgentDir: f.AgentDir, AdditionalSkillPaths: paths,
		NoSkills: true, NoExtensions: true, NoPromptTemplates: true, NoThemes: true, NoContextFiles: true,
		SystemPrompt: new(""), AppendSystemPrompt: []string{},
	})
	if err := loader.Reload(); err != nil {
		return nil, fmt.Errorf("load skills: %w", err)
	}
	result := loader.GetSkills()
	for _, diagnostic := range result.Diagnostics {
		log.Debug().
			Str("path", diagnostic.Path).
			Str("type", diagnostic.Type).
			Msg("ys resources: skill: " + diagnostic.Message)
	}
	skills := make([]SkillInfo, 0, len(result.Skills))
	for _, skill := range result.Skills {
		skills = append(skills, SkillInfo{
			Name: skill.Name, Description: skill.Description, Path: skill.FilePath,
			Scope: scopeOf(skill.FilePath, dirs), ModelInvocable: !skill.DisableModelInvocation,
		})
	}
	return skills, nil
}

func scopeOf(path string, dirs []skillDir) SkillScope {
	for _, dir := range dirs {
		if strings.HasPrefix(path, dir.path+string(filepath.Separator)) {
			return dir.scope
		}
	}
	return SkillScopeUser
}
