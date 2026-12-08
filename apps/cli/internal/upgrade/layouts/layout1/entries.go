package layout1

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode"

	"gopkg.in/yaml.v3"
)

// The memory entry files as 0.28 wrote them: YAML frontmatter in a fixed key
// order, a blank line and the body. The daemon indexes them and writes the
// directory's INDEX.md when it starts.
const (
	entryDateLayout  = "2006-01-02"
	maxSlugRunes     = 64
	fallbackSlug     = "entry"
	maxSummaryRunes  = 120
	entryIndexName   = "INDEX.md"
	entryFileSuffix  = ".md"
	frontmatterFence = "---"
)

// newEntry is one entry layout 1 writes.
type newEntry struct {
	Type, Title, Created, Source, Body string
}

// writeEntries writes one entry per fact into dir and returns the files it
// wrote. Undated facts are dated today. When a write fails it removes the
// files it wrote, so the 0.27 file can be converted again.
func writeEntries(dir string, facts []fact, fileName string, today time.Time) ([]string, error) {
	var written []string
	for _, f := range facts {
		date := f.Date
		if _, err := time.Parse(entryDateLayout, date); err != nil {
			date = today.Format(entryDateLayout)
		}
		e := newEntry{Type: f.Type, Title: f.Title, Created: date, Body: f.Body,
			Source: fmt.Sprintf("migration: %s (%s)", fileName, f.Section)}
		path, err := writeEntry(dir, e)
		if err != nil {
			removeFiles(written)
			return nil, fmt.Errorf("convert %q: %w", e.Title, err)
		}
		written = append(written, path)
	}
	return written, nil
}

// writeEntry writes e under a slug of its title no other file of dir has.
func writeEntry(dir string, e newEntry) (string, error) {
	data, err := marshalEntry(e)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	base := slugify(e.Title)
	for n := 1; ; n++ {
		slug := base
		if n > 1 {
			suffix := "-" + strconv.Itoa(n)
			slug = trimSlug(base, maxSlugRunes-len(suffix)) + suffix
		}
		path := filepath.Join(dir, slug+entryFileSuffix)
		file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
		if os.IsExist(err) {
			continue
		}
		if err != nil {
			return "", err
		}
		_, err = file.Write(data)
		if closeErr := file.Close(); err == nil {
			err = closeErr
		}
		if err != nil {
			_ = os.Remove(path) // a partial entry
			return "", err
		}
		return path, nil
	}
}

// marshalEntry renders e as an active, unpinned entry file.
func marshalEntry(e newEntry) ([]byte, error) {
	if strings.TrimSpace(e.Title) == "" || strings.ContainsAny(e.Title, "\r\n") {
		return nil, fmt.Errorf("title %q is not one line", e.Title)
	}
	header := &yaml.Node{Kind: yaml.MappingNode}
	add := func(key, value, tag string) {
		header.Content = append(header.Content,
			&yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: key},
			&yaml.Node{Kind: yaml.ScalarNode, Tag: tag, Value: value})
	}
	add("type", e.Type, "!!str")
	add("title", e.Title, "!!str")
	add("created", e.Created, "!!timestamp")
	add("updated", e.Created, "!!timestamp")
	add("source", e.Source, "!!str")
	add("status", "active", "!!str")
	add("pinned", "false", "!!bool")
	encoded, err := yaml.Marshal(header)
	if err != nil {
		return nil, err
	}
	var out bytes.Buffer
	out.WriteString(frontmatterFence + "\n")
	out.Write(encoded)
	out.WriteString(frontmatterFence + "\n\n")
	out.WriteString(strings.TrimSpace(e.Body))
	out.WriteString("\n")
	return out.Bytes(), nil
}

// slugify derives a slug from a title: lower-case letters and digits (any
// script) joined by single hyphens, at most maxSlugRunes long.
func slugify(title string) string {
	words := strings.FieldsFunc(strings.ToLower(title), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
	slug := trimSlug(strings.Join(words, "-"), maxSlugRunes)
	if slug == "" || slug+entryFileSuffix == strings.ToLower(entryIndexName) {
		return fallbackSlug
	}
	return slug
}

// trimSlug cuts slug to at most limit runes without a trailing hyphen.
func trimSlug(slug string, limit int) string {
	if runes := []rune(slug); len(runes) > limit {
		slug = string(runes[:limit])
	}
	return strings.TrimRight(slug, "-")
}

// summary returns the first sentence of a body, on one line and at most
// maxSummaryRunes long.
func summary(body string) string {
	line := firstTextLine(body)
	for _, end := range []string{"。", "！", "？", ". ", "! ", "? "} {
		if i := strings.Index(line, end); i >= 0 {
			line = line[:i+len(strings.TrimSpace(end))]
		}
	}
	if runes := []rune(line); len(runes) > maxSummaryRunes {
		line = strings.TrimSpace(string(runes[:maxSummaryRunes-1])) + "…"
	}
	return line
}

// firstTextLine returns the first line of body that is not blank or a
// heading, without its list or quote marker.
func firstTextLine(body string) string {
	for _, line := range strings.Split(body, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		for _, marker := range []string{"- ", "* ", "+ ", "> "} {
			line = strings.TrimSpace(strings.TrimPrefix(line, marker))
		}
		return line
	}
	return ""
}

func removeFiles(paths []string) {
	for _, path := range paths {
		_ = os.Remove(path) // undoing a failed conversion; a missing file is fine
	}
}
