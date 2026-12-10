package cmd

import (
	"strings"

	"github.com/spf13/cobra"
)

// flagString reads a string flag the user typed and trims it once, so
// callers never trim it again.
func flagString(command *cobra.Command, name string) (string, error) {
	value, err := command.Flags().GetString(name)
	return strings.TrimSpace(value), err
}

// flagStringArray reads a repeatable string flag and trims each value once.
// Empty values stay so callers can reject them.
func flagStringArray(command *cobra.Command, name string) ([]string, error) {
	values, err := command.Flags().GetStringArray(name)
	if err != nil {
		return nil, err
	}
	trimmed := make([]string, len(values))
	for index, value := range values {
		trimmed[index] = strings.TrimSpace(value)
	}
	return trimmed, nil
}

// nonEmptyValues drops empty entries from already-trimmed flag values.
func nonEmptyValues(values []string) []string {
	kept := make([]string, 0, len(values))
	for _, value := range values {
		if value != "" {
			kept = append(kept, value)
		}
	}
	return kept
}

// flagStrings reads several string flags with flagString, keyed by name.
func flagStrings(command *cobra.Command, names ...string) (map[string]string, error) {
	values := make(map[string]string, len(names))
	for _, name := range names {
		value, err := flagString(command, name)
		if err != nil {
			return nil, err
		}
		values[name] = value
	}
	return values, nil
}
