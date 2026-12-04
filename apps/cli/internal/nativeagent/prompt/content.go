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

// line is one instruction with optional requirements.
type line struct {
	text  string
	skill string // renders only when this skill is available
	tool  string // renders only when this tool is active
	tasks bool   // renders only when the Local Task tools are active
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

// splitCondition separates a trailing <!-- if ... --> from text.
func splitCondition(text string) (string, line, error) {
	body, comment, found := strings.Cut(text, " <!-- ")
	if !found {
		return text, line{}, nil
	}
	condition, ok := strings.CutSuffix(comment, " -->")
	if !ok {
		return "", line{}, fmt.Errorf("unclosed condition in %q", text)
	}
	fields := strings.Fields(condition)
	switch {
	case len(fields) == 3 && fields[0] == "if" && fields[1] == "any" && fields[2] == "skill":
		return body, line{skill: anySkill}, nil
	case len(fields) == 3 && fields[0] == "if" && fields[1] == "skill":
		return body, line{skill: fields[2]}, nil
	case len(fields) == 3 && fields[0] == "if" && fields[1] == "tool":
		return body, line{tool: fields[2]}, nil
	case len(fields) == 2 && fields[0] == "if" && fields[1] == "tasks":
		return body, line{tasks: true}, nil
	}
	return "", line{}, fmt.Errorf("unknown condition %q", condition)
}
