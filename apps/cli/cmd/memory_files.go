package cmd

import (
	"fmt"
	"os"
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	memoryfile "yishan/apps/cli/internal/memory/file"
)

var memoryReadCmd = &cobra.Command{
	Use:   "read <path>",
	Short: "Read one durable memory file",
	Long: `Read one file under the project's .my-context directory.

The path is relative to .my-context/ and must stay inside it. The project root
comes from --project-root or the nearest ancestor of the working directory that
contains .my-context or .git.`,
	Example: `  yishan memory read architecture/db.md --project-root ~/code/app --output json`,
	Args:    cobra.ExactArgs(1),
	RunE:    runMemoryRead,
}

func runMemoryRead(command *cobra.Command, args []string) error {
	memoryRoot, err := resolveCommandMemoryRoot(command)
	if err != nil {
		return err
	}
	relativePath := strings.TrimSpace(args[0])
	content, err := memoryfile.Read(memoryRoot, relativePath)
	if err != nil {
		return err
	}
	if output.IsJSON() {
		return output.PrintAny(map[string]any{"path": relativePath, "content": content})
	}
	cmdutil.PrintContent(content)
	return nil
}

func resolveCommandProjectRoot(command *cobra.Command) (string, error) {
	projectRoot, err := cmdutil.FlagString(command, "project-root")
	if err != nil {
		return "", err
	}
	workingDirectory, err := os.Getwd()
	if err != nil {
		return "", fmt.Errorf("resolve working directory: %w", err)
	}
	return memoryfile.ResolveProjectRoot(projectRoot, workingDirectory)
}

func resolveCommandMemoryRoot(command *cobra.Command) (string, error) {
	projectRoot, err := resolveCommandProjectRoot(command)
	if err != nil {
		return "", err
	}
	return memoryfile.ResolveProjectMemoryRoot(projectRoot)
}

// registerMemoryReadFlags registers the memory read flags.
func registerMemoryReadFlags(command *cobra.Command) {
	command.Flags().String("project-root", "", "project root containing .my-context")
}

func init() {
	memoryCmd.AddCommand(memoryReadCmd)
	registerMemoryReadFlags(memoryReadCmd)
}
