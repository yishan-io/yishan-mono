// Package legacy reads the memory files of Yishan 0.27 and earlier: the
// project MEMORY.md (bullets under Decisions, Durable Discoveries and Open
// Questions) and the user PERSONA.md (bullets under topic headings). It
// turns each bullet into one fact for the one-time migration to entries. It
// does not read the archive/ files: those stay as documents.
package legacy

import (
	"regexp"
	"strings"

	"yishan/apps/cli/internal/memory/entry"
)

// File names of the legacy memory files.
const (
	ProjectFileName = "MEMORY.md"
	PersonaFileName = "PERSONA.md"
	// MigratedSuffix is appended to a legacy file once it is migrated.
	MigratedSuffix = ".migrated"
)

// openQuestionPrefix marks a migrated open question in its title.
const openQuestionPrefix = "Open question: "

// Fact is one bullet of a legacy file. Date is the bullet's date, or "" when
// it has none. Section is the heading the bullet sat under.
type Fact struct {
	Type    entry.Type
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

// ParseProject reads a project MEMORY.md.
func ParseProject(data []byte) []Fact {
	return parse(data, projectFact)
}

// ParsePersona reads a PERSONA.md; every bullet is a user preference.
func ParsePersona(data []byte) []Fact {
	return parse(data, func(section string, f Fact) Fact {
		f.Type = entry.TypePreference
		return f
	})
}

func projectFact(section string, f Fact) Fact {
	f.Type = entry.TypeDiscovery
	switch strings.ToLower(section) {
	case "decisions", "locked decisions":
		f.Type = entry.TypeDecision
	case "open questions":
		f.Title = openQuestionPrefix + f.Title
	}
	return f
}

// parse splits data into bullets under "## " headings; classify sets the
// type of each. A bullet runs to the next bullet, heading or blank line; text
// outside bullets and empty bullets are skipped.
func parse(data []byte, classify func(section string, f Fact) Fact) []Fact {
	var facts []Fact
	var section string
	var bullet []string
	flush := func() {
		if fact, ok := newFact(section, strings.Join(bullet, "\n")); ok {
			facts = append(facts, classify(section, fact))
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
func newFact(section string, text string) (Fact, bool) {
	tag := bulletTag.FindString(text)
	rest := strings.TrimPrefix(text, tag)
	fact := Fact{Section: section}
	if m := bulletDate.FindStringSubmatch(rest); m != nil {
		fact.Date = m[1]
		rest = rest[len(m[0]):]
	}
	rest = strings.TrimSpace(rest)
	if rest == "" {
		return Fact{}, false
	}
	fact.Title, fact.Body = entry.Summary(rest), rest
	if label := strings.Trim(strings.TrimSpace(tag), "[]"); label != "" {
		fact.Title = label + ": " + fact.Title
	}
	return fact, true
}
