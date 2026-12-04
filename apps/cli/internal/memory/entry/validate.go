package entry

import (
	"errors"
	"fmt"
	"strings"
	"time"
)

// maxTitleRunes bounds a title: it is one line in INDEX.md and in the
// injected catalog.
const maxTitleRunes = 200

// Validate reports the first way e breaks the entry format.
func (e Entry) Validate() error {
	if err := ValidateSlug(e.Slug); err != nil {
		return err
	}
	if !e.Type.Valid() {
		return fmt.Errorf("%w: %s: unknown type %q", ErrInvalid, e.Slug, e.Type)
	}
	if err := validateTitle(e.Title); err != nil {
		return fmt.Errorf("%w: %s: %w", ErrInvalid, e.Slug, err)
	}
	if err := validateDates(e.Created, e.Updated); err != nil {
		return fmt.Errorf("%w: %s: %w", ErrInvalid, e.Slug, err)
	}
	if err := e.validateStatus(); err != nil {
		return fmt.Errorf("%w: %s: %w", ErrInvalid, e.Slug, err)
	}
	if strings.ContainsRune(e.Source, '\n') {
		return fmt.Errorf("%w: %s: source must be one line", ErrInvalid, e.Slug)
	}
	if strings.TrimSpace(e.Body) == "" {
		return fmt.Errorf("%w: %s: body must not be empty", ErrInvalid, e.Slug)
	}
	return nil
}

func validateTitle(title string) error {
	switch {
	case strings.TrimSpace(title) == "":
		return errors.New("title must not be empty")
	case strings.ContainsAny(title, "\r\n"):
		return errors.New("title must be one line")
	case len([]rune(title)) > maxTitleRunes:
		return fmt.Errorf("title must be at most %d characters", maxTitleRunes)
	default:
		return nil
	}
}

func validateDates(created string, updated string) error {
	createdAt, err := time.Parse(DateLayout, created)
	if err != nil {
		return fmt.Errorf("created %q must be YYYY-MM-DD", created)
	}
	updatedAt, err := time.Parse(DateLayout, updated)
	if err != nil {
		return fmt.Errorf("updated %q must be YYYY-MM-DD", updated)
	}
	if updatedAt.Before(createdAt) {
		return fmt.Errorf("updated %s is before created %s", updated, created)
	}
	return nil
}

func (e Entry) validateStatus() error {
	if !e.Status.valid() {
		return fmt.Errorf("unknown status %q", e.Status)
	}
	if e.Status == StatusActive {
		if e.SupersededBy != "" {
			return errors.New("an active entry must not set supersededBy")
		}
		return nil
	}
	if e.SupersededBy == e.Slug {
		return errors.New("an entry cannot supersede itself")
	}
	if err := ValidateSlug(e.SupersededBy); err != nil {
		return fmt.Errorf("supersededBy: %w", err)
	}
	return nil
}
