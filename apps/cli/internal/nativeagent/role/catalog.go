package role

import (
	"cmp"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
)

//go:embed builtin
var builtin embed.FS

const (
	builtinDir = "builtin"
	// fileExt is a role file's extension; the name before it is the role's.
	fileExt = ".md"
)

// UserDir is where the user's roles live in the agent home.
func UserDir(agentDir string) string { return filepath.Join(agentDir, "agents") }

// Catalog finds the roles: the built-in ones, replaced by user roles of the
// same name. It reads the files on every call, so edits apply to the next run.
type Catalog struct {
	// UserDir holds the user's role files; empty for built-in roles only.
	UserDir string
}

// Listing is every role, sorted by name, plus the user role files that could
// not be loaded. A built-in role stays listed when the user file meant to
// replace it is broken.
type Listing struct {
	Roles    []Role
	Problems []*InvalidError
}

// List loads every role, disabled ones included.
func (c Catalog) List() (Listing, error) {
	roles, err := builtinRoles()
	if err != nil {
		return Listing{}, err
	}
	user, problems, err := c.userRoles()
	if err != nil {
		return Listing{}, err
	}
	byName := make(map[string]Role, len(roles)+len(user))
	for _, role := range roles {
		byName[role.Name] = role
	}
	for _, role := range user {
		_, role.Overrides = byName[role.Name]
		byName[role.Name] = role
	}
	listing := Listing{Problems: problems}
	for _, role := range byName {
		listing.Roles = append(listing.Roles, role)
	}
	slices.SortFunc(listing.Roles, func(a, b Role) int { return cmp.Compare(a.Name, b.Name) })
	return listing, nil
}

// Get returns the usable role called name. A broken user file of that name is
// reported rather than silently falling back to the built-in role.
func (c Catalog) Get(name string) (Role, error) {
	listing, err := c.List()
	if err != nil {
		return Role{}, err
	}
	for _, problem := range listing.Problems {
		if fileRoleName(problem.Path) == name {
			return Role{}, problem
		}
	}
	index := slices.IndexFunc(listing.Roles, func(role Role) bool { return role.Name == name })
	if index < 0 {
		return Role{}, fmt.Errorf("%w: %s", ErrNotFound, name)
	}
	if role := listing.Roles[index]; !role.Disabled {
		return role, nil
	}
	return Role{}, fmt.Errorf("%w: %s", ErrDisabled, name)
}

// builtinRoles parses the embedded roles; a broken one is a build defect.
func builtinRoles() ([]Role, error) {
	entries, err := builtin.ReadDir(builtinDir)
	if err != nil {
		return nil, fmt.Errorf("read the built-in roles: %w", err)
	}
	roles := make([]Role, 0, len(entries))
	for _, entry := range entries {
		file := path.Join(builtinDir, entry.Name())
		content, err := builtin.ReadFile(file)
		if err != nil {
			return nil, fmt.Errorf("read the built-in role %s: %w", entry.Name(), err)
		}
		role, invalid := load(file, content)
		if invalid != nil {
			return nil, fmt.Errorf("built-in role: %w", invalid)
		}
		role.Source = SourceBuiltin
		roles = append(roles, role)
	}
	return roles, nil
}

// userRoles parses the role files in UserDir; a missing directory has none.
func (c Catalog) userRoles() ([]Role, []*InvalidError, error) {
	if c.UserDir == "" {
		return nil, nil, nil
	}
	entries, err := os.ReadDir(c.UserDir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil, nil
	}
	if err != nil {
		return nil, nil, fmt.Errorf("read the user roles: %w", err)
	}
	var roles []Role
	var problems []*InvalidError
	for _, entry := range entries {
		if entry.IsDir() || strings.HasPrefix(entry.Name(), ".") || filepath.Ext(entry.Name()) != fileExt {
			continue
		}
		role, problem := c.userRole(filepath.Join(c.UserDir, entry.Name()))
		if problem != nil {
			problems = append(problems, problem)
			continue
		}
		roles = append(roles, role)
	}
	return roles, problems, nil
}

func (c Catalog) userRole(file string) (Role, *InvalidError) {
	content, err := os.ReadFile(file)
	if err != nil {
		return Role{}, &InvalidError{Path: file, Reason: "cannot be read: " + err.Error()}
	}
	role, invalid := load(file, content)
	if invalid != nil {
		return Role{}, invalid
	}
	role.Source = SourceUser
	role.Path = file
	return role, nil
}

// load parses a role file and checks that its name is the file's.
func load(file string, content []byte) (Role, *InvalidError) {
	role, invalid := parse(content)
	if invalid != nil {
		invalid.Path = file
		return Role{}, invalid
	}
	if want := fileRoleName(file); role.Name != want {
		reason := fmt.Sprintf("must be %q, the file's name", want)
		return Role{}, &InvalidError{Path: file, Field: "name", Reason: reason}
	}
	return role, nil
}

// fileRoleName is the role name a file holds: its base name without ".md".
func fileRoleName(file string) string {
	return strings.TrimSuffix(path.Base(filepath.ToSlash(file)), fileExt)
}
