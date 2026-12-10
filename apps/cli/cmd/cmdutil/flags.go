package cmdutil

import (
	"strings"

	"github.com/spf13/cobra"
)

// FlagString reads a string flag the user typed and trims it once, so
// callers never trim it again.
func FlagString(command *cobra.Command, name string) (string, error) {
	value, err := command.Flags().GetString(name)
	return strings.TrimSpace(value), err
}

// FlagStringArray reads a repeatable string flag and trims each value once.
// Empty values stay so callers can reject them.
func FlagStringArray(command *cobra.Command, name string) ([]string, error) {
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

// NonEmptyValues drops empty entries from already-trimmed flag values.
func NonEmptyValues(values []string) []string {
	kept := make([]string, 0, len(values))
	for _, value := range values {
		if value != "" {
			kept = append(kept, value)
		}
	}
	return kept
}

// FlagStrings reads several string flags with FlagString, keyed by name.
func FlagStrings(command *cobra.Command, names ...string) (map[string]string, error) {
	values := make(map[string]string, len(names))
	for _, name := range names {
		value, err := FlagString(command, name)
		if err != nil {
			return nil, err
		}
		values[name] = value
	}
	return values, nil
}
