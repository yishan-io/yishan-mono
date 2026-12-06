package mcpclient

import "fmt"

// InvalidError is a server configuration the agent cannot use.
type InvalidError struct {
	Server string
	Reason string
}

func (e *InvalidError) Error() string {
	return fmt.Sprintf("MCP server %q: %s", e.Server, e.Reason)
}

// FileError is a configuration file that cannot be read.
type FileError struct {
	Path string
	Err  error
}

func (e *FileError) Error() string { return fmt.Sprintf("MCP configuration %s: %v", e.Path, e.Err) }

func (e *FileError) Unwrap() error { return e.Err }
