package role

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
)

var (
	// ErrInvalidName is a role name that cannot name a file.
	ErrInvalidName = errors.New("ys role: a name is lowercase letters, digits, - and _")
	// ErrExists is returned by Save for a new role whose name is taken.
	ErrExists = errors.New("ys role: a role of that name exists")
	// ErrStale is returned by Save when the role changed since it was read.
	ErrStale = errors.New("ys role: the role changed since it was read")
	// ErrBuiltin is returned by Remove for a built-in role the user did not
	// replace: there is nothing of the user's to remove.
	ErrBuiltin = errors.New("ys role: a built-in role cannot be removed")
)

var namePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]*$`)

// Definition is a role's file as the user edits it.
type Definition struct {
	Name    string
	Content string
	Source  Source
	// Overrides is set on a user file that replaces a built-in role.
	Overrides bool
	// HasBuiltin is set when removing the user file brings a built-in
	// role back.
	HasBuiltin bool
}

// Definition reads the file of the role called name: the user's file, else
// the built-in one. A user file that does not load is still returned, so it
// can be fixed.
func (c Catalog) Definition(name string) (Definition, error) {
	if !namePattern.MatchString(name) {
		return Definition{}, fmt.Errorf("%w: %q", ErrInvalidName, name)
	}
	builtinContent, builtinErr := builtin.ReadFile(path.Join(builtinDir, name+fileExt))
	hasBuiltin := builtinErr == nil
	content, err := c.readUserFile(name)
	switch {
	case err == nil:
		return Definition{
			Name: name, Content: string(content), Source: SourceUser, Overrides: hasBuiltin, HasBuiltin: hasBuiltin,
		}, nil
	case !errors.Is(err, fs.ErrNotExist):
		return Definition{}, fmt.Errorf("read the role %s: %w", name, err)
	case hasBuiltin:
		return Definition{Name: name, Content: string(builtinContent), Source: SourceBuiltin, HasBuiltin: true}, nil
	}
	return Definition{}, fmt.Errorf("%w: %s", ErrNotFound, name)
}

// readUserFile reads the user's file of a role; without a user directory
// there is none.
func (c Catalog) readUserFile(name string) ([]byte, error) {
	if c.UserDir == "" {
		return nil, fs.ErrNotExist
	}
	return os.ReadFile(c.userFile(name))
}

// Save writes the user's file of a role, which replaces a built-in role of
// its name. A new role (create) must not exist yet; an edit with expected
// set fails with ErrStale when the role no longer reads expected. The content
// must load as the role called name.
func (c Catalog) Save(name, content string, create bool, expected *string) error {
	if c.UserDir == "" {
		return errors.New("ys role: no directory for user roles")
	}
	if !namePattern.MatchString(name) {
		return fmt.Errorf("%w: %q", ErrInvalidName, name)
	}
	if _, invalid := load(name+fileExt, []byte(content)); invalid != nil {
		invalid.Path = ""
		return invalid
	}
	current, err := c.Definition(name)
	switch {
	case err != nil && !errors.Is(err, ErrNotFound):
		return err
	case create && err == nil:
		return fmt.Errorf("%w: %s", ErrExists, name)
	case !create && err != nil:
		return err
	case expected != nil && current.Content != *expected:
		return fmt.Errorf("%w: %s", ErrStale, name)
	}
	if err := os.MkdirAll(c.UserDir, 0o755); err != nil {
		return fmt.Errorf("create the roles directory: %w", err)
	}
	return writeAtomically(c.userFile(name), []byte(content))
}

// Remove deletes the user's file of a role: a user role goes away, a
// replaced built-in role comes back.
func (c Catalog) Remove(name string) error {
	current, err := c.Definition(name)
	if err != nil {
		return err
	}
	if current.Source == SourceBuiltin {
		return fmt.Errorf("%w: %s", ErrBuiltin, name)
	}
	if err := os.Remove(c.userFile(name)); err != nil {
		return fmt.Errorf("remove the role %s: %w", name, err)
	}
	return nil
}

func (c Catalog) userFile(name string) string { return filepath.Join(c.UserDir, name+fileExt) }

// writeAtomically replaces file, so a role is never read half written.
func writeAtomically(file string, content []byte) error {
	temp, err := os.CreateTemp(filepath.Dir(file), ".role-*")
	if err != nil {
		return fmt.Errorf("write the role: %w", err)
	}
	defer func() { _ = os.Remove(temp.Name()) }()
	if _, err := temp.Write(content); err != nil {
		_ = temp.Close()
		return fmt.Errorf("write the role: %w", err)
	}
	if err := temp.Close(); err != nil {
		return fmt.Errorf("write the role: %w", err)
	}
	if err := os.Rename(temp.Name(), file); err != nil {
		return fmt.Errorf("write the role: %w", err)
	}
	return nil
}
