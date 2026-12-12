package sandbox

import (
	"fmt"
	"strings"
)

// profile is the Seatbelt rules of one start.
type profile struct {
	mode Mode
	// tag marks the sandbox's events in the system log.
	tag string
	// allow are folders that may be written, allowPrefixes path prefixes.
	allow, allowPrefixes []string
	// deny are folders inside the allowed ones that may not be written.
	deny []string
}

// args returns the sandbox-exec arguments that apply the profile. Paths go in
// as parameters, never into the rules' text. The rules travel on the command
// line, so there is no file a sandboxed process could change.
func (p profile) args() []string {
	outside := `(allow file-write* (with report) (with message (param "TAG"))`
	if p.mode == ModeEnforce {
		outside = `(deny file-write* (with message (param "TAG"))`
	}
	params := []string{"-D", "TAG=" + p.tag}
	var rules strings.Builder
	// Later rules win. Everything but writes stays allowed.
	rules.WriteString("(version 1)\n(allow default)\n" + outside + ")\n")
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
	return append([]string{"-p", rules.String()}, params...)
}
