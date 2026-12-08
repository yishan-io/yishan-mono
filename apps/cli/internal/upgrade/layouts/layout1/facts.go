package layout1

import (
	"regexp"
	"strings"
)

// The 0.27 memory files, as 0.28 read them: the project MEMORY.md (bullets
// under Decisions, Durable Discoveries and Open Questions) and the user
// PERSONA.md (bullets under topic headings). Each bullet becomes one entry.
const (
	legacyProjectFileName = "MEMORY.md"
	legacyPersonaFileName = "PERSONA.md"
	// migratedSuffix is appended to a 0.27 file once it is converted.
	migratedSuffix = ".migrated"
	// legacyLockSuffix names the lock file 0.27 kept beside a memory file.
	legacyLockSuffix = ".lock"
	// legacyGlobalDirName is the 0.27 global memory directory, which had no
	// writer; it is removed when empty.
	legacyGlobalDirName = "global"
	openQuestionPrefix  = "Open question: "
)

// Entry types of 0.28.
const (
	typeDecision   = "decision"
	typeDiscovery  = "discovery"
	typePreference = "preference"
)

// fact is one bullet of a 0.27 file. Date is the bullet's date, or "" when
// it has none. Section is the heading the bullet sat under.
type fact struct {
	Type    string
	Section string
	Date    string
	Title   string
	Body    string
}

// bulletDate matches the date a bullet starts with, after its optional tag,
// and the dash that follows it.
var bulletDate = regexp.MustCompile(`^(\d{4}-\d{2}-\d{2})\s*[—–-]\s*`)

// bulletTag matches the optional "[Tag] " a bullet starts with.
var bulletTag = regexp.MustCompile(`^\[[^\]\n]+\]\s*`)

// parseProject reads a project MEMORY.md.
func parseProject(data []byte) []fact {
	return parseFacts(data, func(section string, f fact) fact {
		f.Type = typeDiscovery
		switch strings.ToLower(section) {
		case "decisions", "locked decisions":
			f.Type = typeDecision
		case "open questions":
			f.Title = openQuestionPrefix + f.Title
		}
		return f
	})
}

// parsePersona reads a PERSONA.md; every bullet is a user preference.
func parsePersona(data []byte) []fact {
	return parseFacts(data, func(section string, f fact) fact {
		f.Type = typePreference
		return f
	})
}

// parseFacts splits data into bullets under "## " headings; classify sets
// the type of each. A bullet runs to the next bullet, heading or blank line;
// text outside bullets and empty bullets are skipped.
func parseFacts(data []byte, classify func(section string, f fact) fact) []fact {
	var facts []fact
	var section string
	var bullet []string
	flush := func() {
		if f, ok := newFact(section, strings.Join(bullet, "\n")); ok {
			facts = append(facts, classify(section, f))
		}
		bullet = nil
	}
	for _, line := range strings.Split(strings.ReplaceAll(string(data), "\r\n", "\n"), "\n") {
		switch {
		case strings.HasPrefix(line, "#"):
			flush()
			section = strings.TrimSpace(strings.TrimLeft(line, "#"))
		case isBullet(line):
			flush()
			bullet = []string{strings.TrimSpace(line[1:])}
		case strings.TrimSpace(line) == "":
			flush()
		case bullet != nil:
			bullet = append(bullet, strings.TrimRight(line, " \t"))
		}
	}
	flush()
	return facts
}

// isBullet reports whether line starts a list item: "- text", "* text", or
// a bare "-" or "*".
func isBullet(line string) bool {
	trimmed := strings.TrimRight(line, " \t")
	return trimmed == "-" || trimmed == "*" || strings.HasPrefix(line, "- ") || strings.HasPrefix(line, "* ")
}

// newFact reads the tag, date and text of one bullet. The title is the tag
// ("Invariant: ") and the first sentence of the text; the body is the text.
func newFact(section string, text string) (fact, bool) {
	tag := bulletTag.FindString(text)
	rest := strings.TrimPrefix(text, tag)
	f := fact{Section: section}
	if m := bulletDate.FindStringSubmatch(rest); m != nil {
		f.Date = m[1]
		rest = rest[len(m[0]):]
	}
	rest = strings.TrimSpace(rest)
	if rest == "" {
		return fact{}, false
	}
	f.Title, f.Body = summary(rest), rest
	if label := strings.Trim(strings.TrimSpace(tag), "[]"); label != "" {
		f.Title = label + ": " + f.Title
	}
	return f, true
}
