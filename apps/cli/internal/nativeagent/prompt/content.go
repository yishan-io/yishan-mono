package prompt

import (
	_ "embed"
	"fmt"
	"strings"
)

// AgentToolName is the tool that delegates work to a subagent.
const AgentToolName = "Agent"

// taskToolPrefix marks the Local Task tools.
const taskToolPrefix = "task_"

// anySkill is a requirement satisfied by any available skill.
const anySkill = "*"

// instructionsMarkdown is the agent's own instructions; its header says how
// it is written.
//
//go:embed instructions.md
var instructionsMarkdown string

// audience says which sessions an instruction is for.
type audience string

const (
	audienceAll      audience = ""
	audienceMain     audience = "main"     // sessions the user talks to
	audienceSubagent audience = "subagent" // sessions another session delegated to
)

// line is one instruction with optional requirements; all must hold.
type line struct {
	text     string
	skill    string   // renders only when this skill is available
	tool     string   // renders only when this tool is active
	tasks    bool     // renders only when the Local Task tools are active
	audience audience // renders only for this kind of session
}

// block is one section of the instructions: its heading line comes first.
type block struct {
	name  string
	when  line // the section's own requirement; its text is unused
	lines []line
}

var identity, blocks = mustParse(instructionsMarkdown)

func mustParse(markdown string) (string, []block) {
	identity, parsed, err := parseInstructions(markdown)
	if err != nil {
		panic(fmt.Sprintf("prompt: instructions.md: %v", err))
	}
	return identity, parsed
}

// parseInstructions reads the identity section as written and every other
// section as lines. Text before the first section is the file's own header.
func parseInstructions(markdown string) (string, []block, error) {
	var identity strings.Builder
	var parsed []block
	inIdentity := false
	for _, raw := range strings.Split(markdown, "\n") {
		if heading, ok := strings.CutPrefix(raw, "## "); ok {
			text, when, err := splitCondition(heading)
			if err != nil {
				return "", nil, err
			}
			inIdentity = text == "identity"
			if !inIdentity {
				parsed = append(parsed, block{name: text, when: when})
			}
			continue
		}
		switch {
		case inIdentity:
			identity.WriteString(raw + "\n")
		case len(parsed) > 0 && strings.TrimSpace(raw) != "":
			text, item, err := splitCondition(raw)
			if err != nil {
				return "", nil, err
			}
			item.text = text
			parsed[len(parsed)-1].lines = append(parsed[len(parsed)-1].lines, item)
		}
	}
	return strings.TrimSpace(identity.String()), parsed, nil
}

// splitCondition separates a trailing <!-- if ... --> from text. Terms are
// joined with "and".
func splitCondition(text string) (string, line, error) {
	body, comment, found := strings.Cut(text, " <!-- ")
	if !found {
		return text, line{}, nil
	}
	condition, ok := strings.CutSuffix(comment, " -->")
	if !ok {
		return "", line{}, fmt.Errorf("unclosed condition in %q", text)
	}
	terms, ok := strings.CutPrefix(condition, "if ")
	if !ok {
		return "", line{}, fmt.Errorf("unknown condition %q", condition)
	}
	var parsed line
	for term := range strings.SplitSeq(terms, " and ") {
		if !parsed.addTerm(strings.Fields(term)) {
			return "", line{}, fmt.Errorf("unknown condition %q", condition)
		}
	}
	return body, parsed, nil
}

// addTerm adds one requirement; it reports false for an unknown one.
func (l *line) addTerm(fields []string) bool {
	switch {
	case len(fields) == 2 && fields[0] == "any" && fields[1] == "skill":
		l.skill = anySkill
	case len(fields) == 2 && fields[0] == "skill":
		l.skill = fields[1]
	case len(fields) == 2 && fields[0] == "tool":
		l.tool = fields[1]
	case len(fields) == 1 && fields[0] == "tasks":
		l.tasks = true
	case len(fields) == 1 && (fields[0] == string(audienceMain) || fields[0] == string(audienceSubagent)):
		l.audience = audience(fields[0])
	default:
		return false
	}
	return true
}
