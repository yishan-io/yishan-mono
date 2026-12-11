package automationtool

import (
	"context"
	"regexp"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// cliWrite matches a `yishan automation` command that changes automations
// (also a dev build's binary, such as yishan-dev).
var cliWrite = regexp.MustCompile(`\byishan[\w.-]*\s+automations?\s+(create|update|pause|resume|delete|run)\b`)

// guardReason is what the agent reads when its bash call is blocked.
const guardReason = "An automation's run cannot create, change, delete or run automations."

// Guard is the extension of an automation's own run: it has no automation
// tools, and this blocks the bash calls that would change automations
// through the `yishan automation` CLI instead. It guards against a mistake,
// not a determined agent; reading automations stays allowed.
func Guard() extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "automation-guard",
		Hidden: true,
		Factory: func(api extension.API) error {
			api.OnToolCall(blockCLIWrites)
			return nil
		},
	}
}

func blockCLIWrites(_ context.Context, event extension.ToolCallEvent) (extension.ToolCallEventResult, error) {
	call, ok := event.(extension.CustomToolCallEvent)
	if !ok || call.ToolName != "bash" {
		return extension.ToolCallEventResult{}, nil
	}
	if command, _ := call.Input["command"].(string); cliWrite.MatchString(command) {
		return extension.ToolCallEventResult{Block: true, Reason: guardReason}, nil
	}
	return extension.ToolCallEventResult{}, nil
}
