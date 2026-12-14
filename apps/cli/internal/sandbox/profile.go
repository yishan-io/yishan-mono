package sandbox

import (
	"fmt"
	"slices"
	"strings"
)

// profile is the Seatbelt rules of one start.
type profile struct {
	// mode is what happens to a write outside the allowed folders; off has no
	// rules for writes.
	mode Mode
	// localNetwork allows connections to this computer only.
	localNetwork bool
	// tag marks the sandbox's events in the system log.
	tag string
	// allow are folders that may be written, allowPrefixes path prefixes.
	allow, allowPrefixes []string
	// deny are folders inside the allowed ones that may not be written.
	deny []string
}

// allows reports whether the rules let a process write path, whose symlinks
// are resolved. It decides as the rules of args do.
func (p profile) allows(path string) bool {
	isCovered := func(dir string) bool { return covers(dir, path) }
	if slices.ContainsFunc(p.deny, isCovered) {
		return false
	}
	return strings.HasPrefix(path, "/dev/") || slices.ContainsFunc(p.allow, isCovered) ||
		slices.ContainsFunc(p.allowPrefixes, func(prefix string) bool { return strings.HasPrefix(path, prefix) })
}

// args returns the sandbox-exec arguments that apply the profile. Paths go in
// as parameters, never into the rules' text. The rules travel on the command
// line, so there is no file a sandboxed process could change. Both kinds of
// limits are one profile: macOS cannot run one sandbox inside another.
func (p profile) args() []string {
	var params []string
	// Later rules win. Everything the rules do not name stays allowed.
	rules := "(version 1)\n(allow default)\n"
	if p.mode != ModeOff {
		var writes string
		writes, params = p.writeRules()
		rules += writes
	}
	if p.localNetwork {
		rules += "(deny network-outbound (remote ip))\n(allow network-outbound (remote ip \"localhost:*\"))\n"
	}
	return append([]string{"-p", rules}, params...)
}

func (p profile) writeRules() (text string, params []string) {
	outside := `(allow file-write* (with report) (with message (param "TAG"))`
	if p.mode == ModeEnforce {
		outside = `(deny file-write* (with message (param "TAG"))`
	}
	params = []string{"-D", "TAG=" + p.tag}
	var rules strings.Builder
	rules.WriteString(outside + ")\n")
	rules.WriteString("(allow file-write* (regex #\"^/dev/\")")
	add := func(filter, name, path string) {
		fmt.Fprintf(&rules, " (%s (param %q))", filter, name)
		params = append(params, "-D", name+"="+path)
	}
	for i, path := range p.allow {
		add("subpath", fmt.Sprintf("ALLOW_%d", i), path)
	}
	for i, path := range p.allowPrefixes {
		add("prefix", fmt.Sprintf("PREFIX_%d", i), path)
	}
	rules.WriteString(")\n")
	if len(p.deny) > 0 {
		rules.WriteString(outside)
		for i, path := range p.deny {
			add("subpath", fmt.Sprintf("DENY_%d", i), path)
		}
		rules.WriteString(")\n")
	}
	return rules.String(), params
}
