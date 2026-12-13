package session

import (
	"context"
	"time"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
	"yishan/apps/cli/internal/nativeagent/ui"
)

// uiBridge is the SDK's UI context over a ui.Port: select, confirm, input and
// notify reach the user; everything a terminal UI would draw (widgets,
// footers, editor text) falls through to the SDK's no-op UI.
type uiBridge struct {
	extension.UIContext
	port ui.Port
}

func uiContextFor(port ui.Port) extension.UIContext {
	if port == nil {
		return extension.NoopUIContext
	}
	return &uiBridge{UIContext: extension.NoopUIContext, port: port}
}

// Select returns the chosen option, or "" when the user dismissed it (the
// SDK's undefined).
func (b *uiBridge) Select(
	ctx context.Context,
	title string,
	options []string,
	opts extension.ExtensionUIDialogOptions,
) (string, error) {
	choices := make([]ui.Option, 0, len(options))
	for _, option := range options {
		choices = append(choices, ui.Option{Title: option})
	}
	answer, err := ui.AskOne(
		ctx,
		b.port,
		ui.Question{Kind: ui.KindChoice, Text: title, Options: choices, Timeout: dialogTimeout(opts)},
	)
	if err != nil || answer.Cancelled || len(answer.Selections) == 0 {
		return "", err
	}
	return answer.Selections[0], nil
}

// Confirm returns false when the user declined or dismissed it.
func (b *uiBridge) Confirm(
	ctx context.Context,
	title, message string,
	opts extension.ExtensionUIDialogOptions,
) (bool, error) {
	answer, err := ui.AskOne(
		ctx,
		b.port,
		ui.Question{Kind: ui.KindConfirm, Text: title, Context: message, Timeout: dialogTimeout(opts)},
	)
	if err != nil {
		return false, err
	}
	return answer.Confirmed && !answer.Cancelled, nil
}

// Input returns the typed text, or "" when the user dismissed it.
func (b *uiBridge) Input(
	ctx context.Context,
	title, placeholder string,
	opts extension.ExtensionUIDialogOptions,
) (string, error) {
	answer, err := ui.AskOne(
		ctx,
		b.port,
		ui.Question{Kind: ui.KindText, Text: title, Placeholder: placeholder, Timeout: dialogTimeout(opts)},
	)
	if err != nil || answer.Cancelled {
		return "", err
	}
	return answer.Text, nil
}

// Notify forwards a notice; unknown kinds are shown as info. The MCP
// extension's notices point to Yishan's settings rather than to /mcp.
func (b *uiBridge) Notify(message, kind string) {
	level := ui.Level(kind)
	if level != ui.LevelWarning && level != ui.LevelError {
		level = ui.LevelInfo
	}
	b.port.Notify(mcpservers.UserNotice(message), level)
}

func dialogTimeout(opts extension.ExtensionUIDialogOptions) time.Duration {
	if opts.Timeout == nil || *opts.Timeout <= 0 {
		return 0
	}
	return time.Duration(*opts.Timeout * float64(time.Millisecond))
}
