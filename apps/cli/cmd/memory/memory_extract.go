package memory

import (
	"encoding/json"
	"fmt"
	"io"
	"os"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/internal/memory/extract"
	"yishan/apps/cli/internal/rpc"
)

// claudeHookInput is the part of a Claude Code hook's stdin the command reads.
type claudeHookInput struct {
	SessionID      string `json:"session_id"`
	TranscriptPath string `json:"transcript_path"`
}

func (r *runner) newExtractCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "extract",
		Short: "Ask the daemon to read a Claude Code session into memory",
		Long: `Read a Claude Code hook's JSON input from stdin and ask the daemon to extract
memory from that session's transcript once it has been quiet for a while. The
Stop hook Yishan installs runs it; extraction must be turned on in settings.`,
		Example: `  echo '{"session_id":"…","transcript_path":"…"}' | yishan memory extract --claude-hook`,
		Args:    cobra.NoArgs,
		RunE:    r.runMemoryExtract,
	}
	addMemoryProjectFlags(command)
	command.Flags().Bool("claude-hook", false, "read a Claude Code hook's input from stdin")
	return command
}

func (r *runner) runMemoryExtract(command *cobra.Command, _ []string) error {
	if hook, _ := command.Flags().GetBool("claude-hook"); !hook {
		return cmdutil.NewUsageError("pass --claude-hook and the hook input on stdin")
	}
	input, err := readClaudeHookInput()
	if err != nil {
		return err
	}
	params := extract.ClaudeParams{
		SessionID: input.SessionID, TranscriptPath: input.TranscriptPath, ProjectID: memoryProject(command),
	}
	var result rpc.OKResult
	return r.callMemory(rpc.MethodMemoryExtract, params, &result)
}

// readClaudeHookInput reads a Claude Code hook's JSON input from stdin.
func readClaudeHookInput() (claudeHookInput, error) {
	var input claudeHookInput
	raw, err := io.ReadAll(io.LimitReader(os.Stdin, 1<<20))
	if err != nil {
		return input, fmt.Errorf("read hook input: %w", err)
	}
	if err := json.Unmarshal(raw, &input); err != nil {
		return input, cmdutil.NewUsageError("decode hook input: %v", err)
	}
	return input, nil
}
