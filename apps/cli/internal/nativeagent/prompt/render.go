// Package prompt renders the Yishan agent's system prompt. The whole prompt
// is ours: no SYSTEM.md, APPEND_SYSTEM.md or SDK preamble is used. Render is
// deterministic, so the same input always yields the same string and the
// provider's prompt cache keeps hitting.
package prompt

import (
	"slices"
	"strings"
)

// Tool is one model-visible tool.
type Tool struct {
	Name       string
	Snippet    string   // one-line description for the tools section
	Guidelines []string // rules that apply while the tool is active
}

// ContextFile is a project instruction file such as AGENTS.md.
type ContextFile struct {
	Path    string
	Content string
}

// Skill is a skill the model may load.
type Skill struct {
	Name        string
	Description string
	Path        string
}

// Input is everything the prompt is rendered from.
type Input struct {
	CWD          string
	Tools        []Tool   // active and model-visible, in order
	Guidelines   []string // prompt-level rules contributed by extensions
	ContextFiles []ContextFile
	Skills       []Skill
	// Sections are tagged blocks other extensions contribute, such as the
	// session's memory, in the order they were added.
	Sections []Section
	// Role makes the prompt a subagent's; nil renders a main session's.
	Role *Role
}

// Role is the subagent role a delegated session runs.
type Role struct {
	Name   string
	Prompt string
}

// Section is one tagged block of the prompt; an empty one is left out.
type Section struct {
	Name    string
	Content string
}

// section is one tagged block; empty sections are left out.
type section struct {
	name    string
	content string
}

// BasePrompt is the prompt the SDK records when it builds a session, before
// the first run renders the full one. It carries the Yishan identity, so a
// session file never names another agent.
func BasePrompt() string { return identity }

// Render returns the system prompt. Stable sections come first so a change
// in tools or skills invalidates as little of the cached prefix as possible.
func Render(in Input) string {
	sections := make([]section, 0, len(blocks)+len(in.Sections)+6)
	for _, b := range blocks {
		sections = append(sections, section{b.name, renderIf(in.satisfies(b.when), b.lines, in)})
	}
	if in.Role != nil {
		sections = append(sections, section{"role", strings.TrimSpace(in.Role.Prompt)})
	}
	sections = append(sections, []section{
		{"tools", renderTools(in.Tools)},
		{"rules", renderRules(in)},
		{"project_context", renderContextFiles(in.ContextFiles)},
		{"skills", renderSkills(in)},
	}...)
	for _, contributed := range in.Sections {
		sections = append(sections, section{contributed.Name, strings.TrimSpace(contributed.Content)})
	}
	sections = append(sections, section{"cwd", strings.ReplaceAll(in.CWD, `\`, "/")})
	var out strings.Builder
	out.WriteString(identity)
	for _, s := range sections {
		if strings.TrimSpace(s.content) == "" {
			continue
		}
		out.WriteString("\n\n<" + s.name + ">\n" + s.content + "\n</" + s.name + ">")
	}
	return out.String()
}

func renderIf(include bool, lines []line, in Input) string {
	if !include {
		return ""
	}
	return renderLines(lines, in)
}

// renderLines renders the lines whose requirements hold. A block whose only
// remaining line is its heading renders nothing.
func renderLines(lines []line, in Input) string {
	var kept []string
	for _, l := range lines {
		if in.satisfies(l) {
			kept = append(kept, l.text)
		}
	}
	if len(kept) <= 1 {
		return ""
	}
	return strings.Join(kept, "\n")
}

func (in Input) satisfies(l line) bool {
	switch {
	case l.skill == anySkill && len(in.Skills) == 0:
		return false
	case l.skill != "" && l.skill != anySkill && !in.hasSkill(l.skill):
		return false
	case l.tool != "" && !in.hasTool(l.tool):
		return false
	case l.tasks && !in.hasTaskTools():
		return false
	case l.audience == audienceMain && in.Role != nil, l.audience == audienceSubagent && in.Role == nil:
		return false
	}
	return true
}

func (in Input) hasTool(name string) bool {
	return slices.ContainsFunc(in.Tools, func(t Tool) bool { return t.Name == name })
}

func (in Input) hasTaskTools() bool {
	return slices.ContainsFunc(in.Tools, func(t Tool) bool { return strings.HasPrefix(t.Name, taskToolPrefix) })
}

func (in Input) hasSkill(name string) bool {
	return slices.ContainsFunc(in.Skills, func(s Skill) bool { return s.Name == name })
}

func renderTools(tools []Tool) string {
	var lines []string
	for _, tool := range tools {
		if tool.Snippet != "" {
			lines = append(lines, "- "+tool.Name+": "+tool.Snippet)
		}
	}
	if len(lines) == 0 {
		return ""
	}
	return strings.Join(lines, "\n") + "\n\nAdditional tools may be available."
}

// renderRules lists each tool's rules in tool order, then prompt-level rules,
// without duplicates.
func renderRules(in Input) string {
	seen := map[string]bool{}
	var lines []string
	add := func(rule string) {
		rule = strings.TrimSpace(rule)
		if rule != "" && !seen[rule] {
			seen[rule] = true
			lines = append(lines, "- "+rule)
		}
	}
	if in.hasTool("bash") && !in.hasTool("grep") && !in.hasTool("find") && !in.hasTool("ls") {
		add("Use bash for file operations like ls, rg, find")
	}
	for _, tool := range in.Tools {
		for _, rule := range tool.Guidelines {
			add(rule)
		}
	}
	for _, rule := range in.Guidelines {
		add(rule)
	}
	return strings.Join(lines, "\n")
}

func renderContextFiles(files []ContextFile) string {
	if len(files) == 0 {
		return ""
	}
	parts := []string{"Project-specific instructions and guidelines:"}
	for _, file := range files {
		parts = append(
			parts,
			`<project_instructions path="`+xmlEscaper.Replace(
				file.Path,
			)+`">`+"\n"+file.Content+"\n</project_instructions>",
		)
	}
	return strings.Join(parts, "\n\n")
}

var xmlEscaper = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&apos;")

// renderSkills lists the skills as Agent Skills XML. Skills need a tool that
// can read their file; without read or bash none are listed.
func renderSkills(in Input) string {
	if len(in.Skills) == 0 {
		return ""
	}
	load := ""
	switch {
	case in.hasTool("read"):
		load = "Use the read tool to load a skill's file when the task matches its description."
	case in.hasTool("bash"):
		load = "Use bash to load a skill's file when the task matches its description."
	default:
		return ""
	}
	lines := []string{
		"The following skills provide specialized instructions for specific tasks.",
		load,
		"Resolve relative paths against the skill's directory (parent of SKILL.md). Use absolute paths in tool calls.",
		"",
		"<available_skills>",
	}
	for _, skill := range in.Skills {
		lines = append(lines,
			"  <skill>",
			"    <name>"+xmlEscaper.Replace(skill.Name)+"</name>",
			"    <description>"+xmlEscaper.Replace(skill.Description)+"</description>",
			"    <location>"+xmlEscaper.Replace(skill.Path)+"</location>",
			"  </skill>",
		)
	}
	lines = append(lines, "</available_skills>")
	return strings.Join(lines, "\n")
}
