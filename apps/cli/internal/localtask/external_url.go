package localtask

import (
	"fmt"
	"net/url"
	"strings"
)

// ValidateExternalURL accepts an absolute http or https URL with a host. A
// Local Task's external URL only points at where the work came from (a Jira,
// Linear or GitHub issue); nothing is synced from it.
func ValidateExternalURL(raw string) error {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return fmt.Errorf("externalUrl must be an http or https URL: %w", ErrInvalidTask)
	}
	return nil
}

// optionalExternalURL trims a create value and maps blank to no link.
func optionalExternalURL(raw string) *string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

// trimmedExternalURL trims an update value, keeping blank as the clear signal.
func trimmedExternalURL(raw *string) *string {
	if raw == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*raw)
	return &trimmed
}
