package role

import (
	"errors"
	"fmt"
)

var (
	// ErrNotFound is returned by Get for a name no role has.
	ErrNotFound = errors.New("ys role: not found")
	// ErrDisabled is returned by Get for a role that is turned off.
	ErrDisabled = errors.New("ys role: disabled")
)

// InvalidError reports a role file that cannot be loaded.
type InvalidError struct {
	// Path is the file; empty while parsing content without one.
	Path string
	// Field is the frontmatter field at fault; empty for the file's shape.
	Field  string
	Reason string
}

func (e *InvalidError) Error() string {
	where := "ys role"
	if e.Path != "" {
		where += " " + e.Path
	}
	if e.Field == "" {
		return fmt.Sprintf("%s: %s", where, e.Reason)
	}
	return fmt.Sprintf("%s: %s %s", where, e.Field, e.Reason)
}
