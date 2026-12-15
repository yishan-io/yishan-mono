package claudestream

import "strings"

// readOnlyTools are the built-in tools of a read-only session: they read,
// search and ask, and change nothing. Bash is not among them, as a command
// can write.
var readOnlyTools = []string{"Read", "Grep", "Glob", "WebFetch", "WebSearch", askUserQuestionTool}

// readOnlyMessage denies a call that needs approval in a read-only session.
const readOnlyMessage = "This chat can only read and search, so this action was denied. " +
	"Answer with what you can read, and say what you could not do."

// readOnlyArgs make Claude Code offer only readOnlyTools and start no MCP
// server, whose tools could change things. They guard against mistakes; they
// are not a security boundary.
func readOnlyArgs() []string {
	return []string{"--tools", strings.Join(readOnlyTools, ","), "--strict-mcp-config"}
}
