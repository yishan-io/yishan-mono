package sandbox

import (
	"encoding/json"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// tagPrefix starts the tag of every sandbox Yishan starts.
const tagPrefix = "yishan-sandbox:"

// event is one report of the kernel about a sandboxed write.
type event struct {
	tag     string
	program string
	path    string
	blocked bool
	count   int
}

// eventPattern matches a report, for example
//
//	Sandbox: touch(123) deny(1) file-write-create /Users/me/other/file
//	yishan-sandbox:<id>
//
// Repeats arrive as "3 duplicate reports for Sandbox: ...".
var eventPattern = regexp.MustCompile(
	`(?s)^(?:(\d+) duplicate reports? for )?Sandbox: (.+?)\(\d+\) (allow|deny)(?:\(\d+\))? file-write\S* ` +
		`(/.*)\n(` + tagPrefix + `[0-9a-f-]+)\s*$`)

// atomicWriteSuffix ends the temporary file some editors, Claude Code's file
// tools among them, write beside the target and then rename.
var atomicWriteSuffix = regexp.MustCompile(`\.tmp\.\d+\.[0-9a-f]+$`)

// parseLogLine reads one line of `log stream --style ndjson`.
func parseLogLine(line []byte) (event, bool) {
	var entry struct {
		Message string `json:"eventMessage"`
	}
	if json.Unmarshal(line, &entry) != nil {
		return event{}, false
	}
	match := eventPattern.FindStringSubmatch(entry.Message)
	if match == nil {
		return event{}, false
	}
	count := 1
	if match[1] != "" {
		count, _ = strconv.Atoi(match[1]) // the pattern only matches digits
	}
	return event{
		tag: match[5], program: match[2], path: atomicWriteSuffix.ReplaceAllString(match[4], ""),
		blocked: match[3] == "deny", count: count,
	}, true
}

// toWrite turns an event into the write it reports for owner.
func (e event) toWrite(source tracked) Write {
	program := e.program
	if program == source.fileName {
		program = source.programName
	}
	return Write{
		OwnerKind: source.owner.Kind, SessionID: source.owner.SessionID, WorkspaceID: source.owner.WorkspaceID,
		ProjectID: source.owner.ProjectID, Title: source.owner.Title, Program: program,
		Folder: filepath.Dir(strings.TrimSuffix(e.path, "/")), Path: e.path, Blocked: e.blocked, Count: e.count,
	}
}
