package cmdutil

import (
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/spf13/cobra"
)

// ReadContentInput resolves text content from a flag, a file, or stdin so
// callers never have to escape multi-line Markdown on the command line.
// The content flag and --file are mutually exclusive.
func ReadContentInput(command *cobra.Command, contentFlag string) (string, error) {
	content, err := command.Flags().GetString(contentFlag)
	if err != nil {
		return "", err
	}
	hasContent := command.Flags().Changed(contentFlag)
	hasFile := command.Flags().Changed("file")
	if hasContent && hasFile {
		return "", NewUsageError("--%s and --file cannot be combined", contentFlag)
	}
	if !hasContent && !hasFile {
		return "", NewUsageError("content is required: pass --%s, --file <path>, or --file -", contentFlag)
	}
	resolved := content
	if hasFile {
		if resolved, err = readContentFile(command); err != nil {
			return "", err
		}
	}
	if strings.TrimSpace(resolved) == "" {
		return "", NewUsageError("content must not be empty")
	}
	return resolved, nil
}

// PrintContent writes document text exactly as stored, adding only the final
// newline a terminal needs.
func PrintContent(content string) {
	fmt.Fprint(os.Stdout, content)
	if !strings.HasSuffix(content, "\n") {
		fmt.Println()
	}
}

func readContentFile(command *cobra.Command) (string, error) {
	filePath, err := FlagString(command, "file")
	if err != nil {
		return "", err
	}
	if filePath == "-" {
		payload, readErr := io.ReadAll(command.InOrStdin())
		if readErr != nil {
			return "", fmt.Errorf("read content from stdin: %w", readErr)
		}
		return string(payload), nil
	}
	payload, readErr := os.ReadFile(filePath)
	if readErr != nil {
		return "", fmt.Errorf("read content file: %w", readErr)
	}
	return string(payload), nil
}
