// Package skillstore serves the skill.* methods: the skills every Yishan agent
// session loads, wherever it runs, and the global skills the skills CLI
// (npx skills) adds, updates and removes in ~/.agents/skills.
package skillstore

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"yishan/apps/cli/internal/nativeagent/resource"
	"yishan/apps/cli/internal/rpc"
)

// commandTimeout bounds one skills CLI run, which may download a package.
const commandTimeout = 10 * time.Minute

// Kind says where a skill comes from and so who manages it.
type Kind string

const (
	// KindGlobal is a skill in ~/.agents/skills, which the skills CLI manages.
	KindGlobal Kind = "global"
	// KindUser is a skill in the agent home's skills directory, managed by hand.
	KindUser Kind = "user"
	// KindBuiltin is a skill built into the Yishan agent.
	KindBuiltin Kind = "builtin"
)

// SkillInfo is one skill. Path is its SKILL.md, or its file for a skill that
// is a single markdown file.
type SkillInfo struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Path        string `json:"path"`
	Kind        Kind   `json:"kind"`
}

// SkillListResult lists the skills by name.
type SkillListResult struct {
	Skills []SkillInfo `json:"skills"`
}

// SkillDetail is a skill and its files, by path relative to its directory.
type SkillDetail struct {
	SkillInfo
	Files map[string]string `json:"files"`
}

// Store lists skills with the agent's own finder and changes the global ones
// with the skills CLI.
type Store struct {
	finder resource.Finder
	// runCLI runs the skills CLI with args; tests replace it.
	runCLI func(ctx context.Context, args ...string) error
}

// New returns a store for the agent home agentDir. userHome holds
// ~/.agents; empty is the process's home directory.
func New(agentDir, userHome string) *Store {
	return &Store{finder: resource.Finder{AgentDir: agentDir, UserHome: userHome}, runCLI: runSkillsCLI}
}

// Register binds the skill.* methods. A nil store registers them for contract
// generation only.
func (s *Store) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodSkillList, s.List)
	rpc.Register(router, rpc.MethodSkillDetail, s.Detail)
	rpc.Register(router, rpc.MethodSkillAdd, s.Add)
	rpc.Register(router, rpc.MethodSkillRemove, s.Remove)
	rpc.Register(router, rpc.MethodSkillUpdate, s.Update)
	rpc.RegisterNoParams(router, rpc.MethodSkillUpdateAll, s.UpdateAll)
}

// List lists the skills by name.
func (s *Store) List(ctx context.Context) (SkillListResult, error) {
	skills, err := s.skills(ctx)
	if err != nil {
		return SkillListResult{}, rpc.NewError(rpc.CodeServerError, err.Error())
	}
	return SkillListResult{Skills: skills}, nil
}

// Detail returns a skill and its files.
func (s *Store) Detail(ctx context.Context, req rpc.SkillNameParams) (SkillDetail, error) {
	skill, err := s.require(ctx, req.Name)
	if err != nil {
		return SkillDetail{}, err
	}
	files, err := readSkillFiles(skill.Path)
	if err != nil {
		return SkillDetail{}, rpc.NewError(rpc.CodeServerError, fmt.Sprintf("read skill %s: %v", skill.Name, err))
	}
	return SkillDetail{SkillInfo: skill, Files: files}, nil
}

// Add installs a skill package (owner/repo, a GitHub URL, or any source the
// skills CLI accepts) into ~/.agents/skills.
func (s *Store) Add(ctx context.Context, req rpc.SkillSourceParams) (rpc.AddedResult, error) {
	source := strings.TrimSpace(req.Source)
	if source == "" {
		return rpc.AddedResult{}, rpc.NewError(rpc.CodeInvalidParams, "source is required")
	}
	if err := s.run(ctx, "add", source, "--global", "--yes"); err != nil {
		return rpc.AddedResult{}, rpc.NewError(rpc.CodeServerError, "add skill: "+err.Error())
	}
	return rpc.AddedResult{Added: true}, nil
}

// Update updates a global skill to its latest version.
func (s *Store) Update(ctx context.Context, req rpc.SkillNameParams) (rpc.UpdatedResult, error) {
	skill, err := s.requireGlobal(ctx, req.Name)
	if err != nil {
		return rpc.UpdatedResult{}, err
	}
	if err := s.run(ctx, "update", skill.Name, "--global", "--yes"); err != nil {
		return rpc.UpdatedResult{}, rpc.NewError(rpc.CodeServerError, "update skill: "+err.Error())
	}
	return rpc.UpdatedResult{Updated: true}, nil
}

// UpdateAll updates every global skill.
func (s *Store) UpdateAll(ctx context.Context) (rpc.UpdatedResult, error) {
	if err := s.run(ctx, "update", "--global", "--yes"); err != nil {
		return rpc.UpdatedResult{}, rpc.NewError(rpc.CodeServerError, "update all skills: "+err.Error())
	}
	return rpc.UpdatedResult{Updated: true}, nil
}

// Remove removes a global skill. The skills CLI only removes the skills it
// installed, so one put there by hand is deleted from ~/.agents/skills.
func (s *Store) Remove(ctx context.Context, req rpc.SkillNameParams) (rpc.RemovedResult, error) {
	skill, err := s.requireGlobal(ctx, req.Name)
	if err != nil {
		return rpc.RemovedResult{}, err
	}
	if err := s.run(ctx, "remove", skill.Name, "--global", "--yes"); err != nil {
		return rpc.RemovedResult{}, rpc.NewError(rpc.CodeServerError, "remove skill: "+err.Error())
	}
	if _, err := os.Stat(skill.Path); err == nil {
		if err := os.RemoveAll(skillRoot(skill.Path)); err != nil {
			return rpc.RemovedResult{}, rpc.NewError(rpc.CodeServerError, "remove skill: "+err.Error())
		}
	}
	return rpc.RemovedResult{Removed: true}, nil
}

func (s *Store) run(ctx context.Context, args ...string) error {
	ctx, cancel := context.WithTimeout(ctx, commandTimeout)
	defer cancel()
	return s.runCLI(ctx, args...)
}

// skills lists the skills by name, each with the kind of its directory.
func (s *Store) skills(ctx context.Context) ([]SkillInfo, error) {
	found, err := s.finder.UserSkills(ctx)
	if err != nil {
		return nil, err
	}
	globalDir := s.globalDir()
	skills := make([]SkillInfo, 0, len(found))
	for _, skill := range found {
		skills = append(skills, SkillInfo{
			Name: skill.Name, Description: skill.Description, Path: skill.Path,
			Kind: kindOf(skill, globalDir),
		})
	}
	sort.SliceStable(skills, func(i, j int) bool { return skills[i].Name < skills[j].Name })
	return skills, nil
}

func (s *Store) globalDir() string {
	home := s.finder.UserHome
	if home == "" {
		home, _ = os.UserHomeDir()
	}
	if home == "" {
		return ""
	}
	return resource.GlobalSkillsDir(home)
}

func kindOf(skill resource.SkillInfo, globalDir string) Kind {
	switch {
	case skill.Scope == resource.SkillScopeBuiltin:
		return KindBuiltin
	case globalDir != "" && strings.HasPrefix(skill.Path, globalDir+string(filepath.Separator)):
		return KindGlobal
	default:
		return KindUser
	}
}

// require finds the skill called name.
func (s *Store) require(ctx context.Context, name string) (SkillInfo, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return SkillInfo{}, rpc.NewError(rpc.CodeInvalidParams, "name is required")
	}
	skills, err := s.skills(ctx)
	if err != nil {
		return SkillInfo{}, rpc.NewError(rpc.CodeServerError, err.Error())
	}
	for _, skill := range skills {
		if skill.Name == name {
			return skill, nil
		}
	}
	return SkillInfo{}, rpc.NewError(rpc.CodeInvalidParams, fmt.Sprintf("unknown skill %q", name))
}

// requireGlobal finds the skill called name, which only the skills CLI may
// change: one in ~/.agents/skills.
func (s *Store) requireGlobal(ctx context.Context, name string) (SkillInfo, error) {
	skill, err := s.require(ctx, name)
	if err != nil {
		return SkillInfo{}, err
	}
	if skill.Kind != KindGlobal {
		return SkillInfo{}, rpc.NewError(rpc.CodeInvalidParams,
			fmt.Sprintf("%s skills are not managed by the skills CLI: change %s by hand", skill.Kind, skill.Path))
	}
	return skill, nil
}

// skillRoot is the directory of a skill with a SKILL.md, else its file.
func skillRoot(path string) string {
	if filepath.Base(path) == "SKILL.md" {
		return filepath.Dir(path)
	}
	return path
}

// readSkillFiles reads a skill's files by path relative to its directory; a
// skill that is a single markdown file is that file.
func readSkillFiles(path string) (map[string]string, error) {
	root := skillRoot(path)
	if root == path {
		content, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		return map[string]string{filepath.Base(path): string(content)}, nil
	}
	files := map[string]string{}
	err := filepath.WalkDir(root, func(file string, entry os.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		content, err := os.ReadFile(file)
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(root, file)
		if err != nil {
			return err
		}
		files[filepath.ToSlash(rel)] = string(content)
		return nil
	})
	if errors.Is(err, os.ErrNotExist) {
		return nil, fmt.Errorf("skill directory is gone: %w", err)
	}
	return files, err
}
