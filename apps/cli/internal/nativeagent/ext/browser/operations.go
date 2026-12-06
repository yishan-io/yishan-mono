package browser

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/MichaelKinsy/PiG/coding/extension"

	browsersvc "yishan/apps/cli/internal/browser"
)

type tabInput struct {
	TabID string `json:"tabId,omitempty"`
}

type openInput struct {
	URL   string `json:"url"`
	TabID string `json:"tabId,omitempty"`
}

type consoleInput struct {
	TabID               string   `json:"tabId,omitempty"`
	Levels              []string `json:"levels,omitempty"`
	IncludeEarlierLoads bool     `json:"includeEarlierLoads,omitempty"`
	Limit               int      `json:"limit,omitempty"`
}

type networkInput struct {
	TabID               string `json:"tabId,omitempty"`
	FailedOnly          *bool  `json:"failedOnly,omitempty"`
	URLContains         string `json:"urlContains,omitempty"`
	IncludeEarlierLoads bool   `json:"includeEarlierLoads,omitempty"`
	Limit               int    `json:"limit,omitempty"`
	RequestID           string `json:"requestId,omitempty"`
	MaxLength           int    `json:"maxLength,omitempty"`
}

type snapshotInput struct {
	TabID     string `json:"tabId,omitempty"`
	Selector  string `json:"selector,omitempty"`
	MaxLength int    `json:"maxLength,omitempty"`
}

type evaluateInput struct {
	TabID      string `json:"tabId,omitempty"`
	Expression string `json:"expression"`
	MaxLength  int    `json:"maxLength,omitempty"`
}

type clickInput struct {
	TabID string `json:"tabId,omitempty"`
	Ref   int    `json:"ref"`
}

type typeInput struct {
	TabID  string `json:"tabId,omitempty"`
	Ref    int    `json:"ref"`
	Text   string `json:"text"`
	Clear  bool   `json:"clear,omitempty"`
	Submit bool   `json:"submit,omitempty"`
}

type screenshotInput struct {
	TabID    string `json:"tabId,omitempty"`
	FullPage bool   `json:"fullPage,omitempty"`
	Selector string `json:"selector,omitempty"`
}

var noArgs = struct{}{}

func (o operations) runList(ctx context.Context, _ json.RawMessage) (extension.AgentToolResult, error) {
	result, err := call[listResult](ctx, o, browsersvc.OpList, "", noArgs)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return textResult(formatList(result), result), nil
}

func (o operations) runOpen(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[openInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	args := map[string]string{"url": in.URL}
	result, err := call[loadResult](ctx, o, browsersvc.OpOpen, in.TabID, args)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return textResult(formatLoad("Opened", result), result), nil
}

func (o operations) runReload(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[tabInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	result, err := call[loadResult](ctx, o, browsersvc.OpReload, in.TabID, noArgs)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return textResult(formatLoad("Reloaded", result), result), nil
}

func (o operations) runConsole(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[consoleInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	tabID := in.TabID
	in.TabID = ""
	result, err := call[consoleResult](ctx, o, browsersvc.OpConsole, tabID, in)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return textResult(formatConsole(result), result), nil
}

func (o operations) runNetwork(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[networkInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if in.RequestID != "" {
		return o.runBody(ctx, in)
	}
	args := networkInput{FailedOnly: in.FailedOnly, URLContains: in.URLContains,
		IncludeEarlierLoads: in.IncludeEarlierLoads, Limit: in.Limit}
	result, err := call[networkResult](ctx, o, browsersvc.OpNetwork, in.TabID, args)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return textResult(formatNetwork(result, in.FailedOnly == nil || *in.FailedOnly), result), nil
}

func (o operations) runBody(ctx context.Context, in networkInput) (extension.AgentToolResult, error) {
	args := map[string]any{"requestId": in.RequestID}
	if in.MaxLength > 0 {
		args["maxLength"] = in.MaxLength
	}
	result, err := call[bodyResult](ctx, o, browsersvc.OpResponseBody, in.TabID, args)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	details := map[string]any{"tabId": result.TabID, "requestId": in.RequestID, "truncated": result.Truncated}
	return textResult(formatBody(in.RequestID, result), details), nil
}

func (o operations) runSnapshot(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[snapshotInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	tabID := in.TabID
	in.TabID = ""
	result, err := call[snapshotResult](ctx, o, browsersvc.OpSnapshot, tabID, in)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	details := map[string]any{"tabId": result.TabID, "url": result.URL, "truncated": result.Truncated}
	return textResult(formatSnapshot(result), details), nil
}

func (o operations) runScreenshot(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[screenshotInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	tabID := in.TabID
	in.TabID = ""
	result, err := call[screenshotResult](ctx, o, browsersvc.OpScreenshot, tabID, in)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	text := fmt.Sprintf("Screenshot of tab %s (%d×%d).", result.TabID, result.Width, result.Height)
	return imageResult(text, result)
}

func (o operations) runEvaluate(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[evaluateInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	tabID := in.TabID
	in.TabID = ""
	result, err := call[evaluateResult](ctx, o, browsersvc.OpEvaluate, tabID, in)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	details := map[string]any{"tabId": result.TabID, "type": result.Type, "truncated": result.Truncated}
	return textResult(formatEvaluate(result), details), nil
}

func (o operations) runClick(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[clickInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	tabID := in.TabID
	in.TabID = ""
	result, err := call[loadResult](ctx, o, browsersvc.OpClick, tabID, in)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return textResult(formatLoad(fmt.Sprintf("Clicked element %d; now at", in.Ref), result), result), nil
}

func (o operations) runType(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[typeInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	tabID := in.TabID
	in.TabID = ""
	result, err := call[loadResult](ctx, o, browsersvc.OpType, tabID, in)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return textResult(formatLoad(fmt.Sprintf("Typed into element %d; now at", in.Ref), result), result), nil
}
