package entry

import (
	"bytes"
	"fmt"
	"strconv"
	"strings"

	"gopkg.in/yaml.v3"
)

const frontmatterDelimiter = "---"

// frontmatter is the YAML header of an entry file. Unknown keys are ignored
// on read and dropped on the next write.
type frontmatter struct {
	Type         Type   `yaml:"type"`
	Title        string `yaml:"title"`
	Created      string `yaml:"created"`
	Updated      string `yaml:"updated"`
	Source       string `yaml:"source"`
	Status       Status `yaml:"status"`
	SupersededBy string `yaml:"supersededBy"`
	Pinned       bool   `yaml:"pinned"`
}

// Parse reads an entry file. A missing status means active.
func Parse(slug string, data []byte) (Entry, error) {
	header, body, err := splitFrontmatter(string(data))
	if err != nil {
		return Entry{}, fmt.Errorf("%w: %s: %w", ErrInvalid, slug, err)
	}
	var fm frontmatter
	if err := yaml.Unmarshal([]byte(header), &fm); err != nil {
		return Entry{}, fmt.Errorf("%w: %s: frontmatter: %w", ErrInvalid, slug, err)
	}
	if fm.Status == "" {
		fm.Status = StatusActive
	}
	parsed := Entry{
		Slug: slug, Type: fm.Type, Title: strings.TrimSpace(fm.Title), Created: fm.Created, Updated: fm.Updated,
		Source: fm.Source, Status: fm.Status, SupersededBy: fm.SupersededBy, Pinned: fm.Pinned,
		Body: strings.TrimSpace(body),
	}
	if err := parsed.Validate(); err != nil {
		return Entry{}, err
	}
	return parsed, nil
}

// splitFrontmatter splits a file into its YAML header and its body.
func splitFrontmatter(text string) (string, string, error) {
	text = strings.ReplaceAll(strings.TrimPrefix(text, "\uFEFF"), "\r\n", "\n")
	lines := strings.Split(text, "\n")
	if strings.TrimSpace(lines[0]) != frontmatterDelimiter {
		return "", "", fmt.Errorf("the file must start with a %s frontmatter line", frontmatterDelimiter)
	}
	for i := 1; i < len(lines); i++ {
		if strings.TrimSpace(lines[i]) == frontmatterDelimiter {
			return strings.Join(lines[1:i], "\n"), strings.Join(lines[i+1:], "\n"), nil
		}
	}
	return "", "", fmt.Errorf("the frontmatter has no closing %s line", frontmatterDelimiter)
}

// Marshal renders e as an entry file. It fails when e is not valid.
func (e Entry) Marshal() ([]byte, error) {
	if err := e.Validate(); err != nil {
		return nil, err
	}
	header, err := yaml.Marshal(e.headerNode())
	if err != nil {
		return nil, fmt.Errorf("encode frontmatter of %s: %w", e.Slug, err)
	}
	var out bytes.Buffer
	out.WriteString(frontmatterDelimiter + "\n")
	out.Write(header)
	out.WriteString(frontmatterDelimiter + "\n\n")
	out.WriteString(strings.TrimSpace(e.Body))
	out.WriteString("\n")
	return out.Bytes(), nil
}

// headerNode builds the frontmatter in a fixed key order. Dates are written
// as plain scalars; yaml.v3 would quote them when encoding a string.
func (e Entry) headerNode() *yaml.Node {
	node := &yaml.Node{Kind: yaml.MappingNode}
	add := func(key string, value string, tag string) {
		node.Content = append(node.Content,
			&yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: key},
			&yaml.Node{Kind: yaml.ScalarNode, Tag: tag, Value: value})
	}
	add("type", string(e.Type), "!!str")
	add("title", e.Title, "!!str")
	add("created", e.Created, "!!timestamp")
	add("updated", e.Updated, "!!timestamp")
	if e.Source != "" {
		add("source", e.Source, "!!str")
	}
	add("status", string(e.Status), "!!str")
	if e.SupersededBy != "" {
		add("supersededBy", e.SupersededBy, "!!str")
	}
	add("pinned", strconv.FormatBool(e.Pinned), "!!bool")
	return node
}
