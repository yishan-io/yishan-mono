package entry

import (
	"fmt"
	"strconv"
	"strings"
	"unicode"
)

const (
	// maxSlugRunes keeps file names short on every file system.
	maxSlugRunes = 64
	// fallbackSlug names an entry whose title has no letters or digits.
	fallbackSlug = "entry"
	// IndexFileName is the generated catalog of a memory directory. It is
	// never an entry, so no slug may take its name.
	IndexFileName = "INDEX.md"
)

// Slugify derives a slug from a title: lower-case letters and digits (any
// script) joined by single hyphens, at most maxSlugRunes long.
func Slugify(title string) string {
	words := strings.FieldsFunc(strings.ToLower(title), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
	slug := trimSlug(strings.Join(words, "-"), maxSlugRunes)
	if slug == "" {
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

// UniqueSlug returns base, or base with the lowest numeric suffix from -2 on,
// whichever taken reports as free.
func UniqueSlug(base string, taken func(slug string) bool) string {
	if !taken(base) {
		return base
	}
	for n := 2; ; n++ {
		suffix := "-" + strconv.Itoa(n)
		candidate := trimSlug(base, maxSlugRunes-len(suffix)) + suffix
		if !taken(candidate) {
			return candidate
		}
	}
}

// ValidateSlug reports whether slug can name an entry file: lower-case letters,
// digits and single inner hyphens, at most maxSlugRunes long, and not the
// index. Lower case keeps two slugs from naming one file on case-insensitive
// file systems.
func ValidateSlug(slug string) error {
	if slug == "" {
		return fmt.Errorf("%w: slug must not be empty", ErrInvalid)
	}
	if len([]rune(slug)) > maxSlugRunes {
		return fmt.Errorf("%w: slug %q is longer than %d characters", ErrInvalid, slug, maxSlugRunes)
	}
	if strings.EqualFold(slug+FileExt, IndexFileName) {
		return fmt.Errorf("%w: slug %q is reserved", ErrInvalid, slug)
	}
	if strings.HasPrefix(slug, "-") || strings.HasSuffix(slug, "-") || strings.Contains(slug, "--") {
		return fmt.Errorf("%w: slug %q has a misplaced hyphen", ErrInvalid, slug)
	}
	for _, r := range slug {
		if r != '-' && !unicode.IsLetter(r) && !unicode.IsDigit(r) || unicode.IsUpper(r) {
			return fmt.Errorf("%w: slug %q may hold only lower-case letters, digits and hyphens", ErrInvalid, slug)
		}
	}
	return nil
}
