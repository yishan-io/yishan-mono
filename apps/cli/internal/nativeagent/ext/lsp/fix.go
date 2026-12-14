package lsp

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"
)

// fixDetails is the structured outcome of lsp_fix.
type fixDetails struct {
	Path           string       `json:"path"`
	URI            string       `json:"uri"`
	Changed        bool         `json:"changed"`
	Write          bool         `json:"write"`
	Kind           string       `json:"kind"`
	Actions        []actionInfo `json:"actions"`
	AppliedActions []actionInfo `json:"appliedActions"`
	Edits          []textEdit   `json:"edits"`
	Text           *string      `json:"text,omitempty"`
}

// fixOutcome is what a server's code actions did to one file's text.
type fixOutcome struct {
	resolved []codeAction
	applied  []codeAction
	edits    []textEdit
	text     string
}

// runFix asks the server for source fixes of one file, applies their edits to
// the text and, when write is set, saves the result.
func runFix(
	ctx context.Context, server resolvedServer, root string, params fixParams, timeout time.Duration,
	mayWrite WriteCheck,
) (string, fixDetails, error) {
	file, err := resolveSingleFile(server, root, params.Path)
	if err != nil {
		return "", fixDetails{}, err
	}
	kind := strings.TrimSpace(params.Kind)
	if kind == "" {
		kind = "source.fixAll"
	}
	c, stop, err := startServer(ctx, server, root, timeout)
	defer stop()
	if err != nil {
		return "", fixDetails{}, err
	}
	text, err := os.ReadFile(file)
	if err != nil {
		return "", fixDetails{}, fmt.Errorf("read %s: %w", file, err)
	}
	uri := fileURI(file)
	outcome, err := computeFix(ctx, c, server, fixTarget{uri: uri, path: file, root: root, text: string(text)}, kind)
	if err != nil {
		return "", fixDetails{}, err
	}
	changed := outcome.text != string(text)
	if params.Write && changed {
		if err := mayWrite(ctx, "lsp_fix", file); err != nil {
			return "", fixDetails{}, err
		}
		if err := os.WriteFile(file, []byte(outcome.text), 0o644); err != nil {
			return "", fixDetails{}, fmt.Errorf("write %s: %w", file, err)
		}
	}
	details := fixDetailsFor(file, root, uri, kind, params.Write, changed, outcome)
	return formatEditSummary(server.name, root, file, changed, params.Write, outcome.text), details, nil
}

func fixDetailsFor(file, root, uri, kind string, write, changed bool, outcome fixOutcome) fixDetails {
	details := fixDetails{
		Path: relativeTo(root, file), URI: uri, Changed: changed, Write: write, Kind: kind,
		Actions: infoOf(outcome.resolved), AppliedActions: infoOf(outcome.applied), Edits: outcome.edits,
	}
	if details.Edits == nil {
		details.Edits = []textEdit{}
	}
	if !write {
		details.Text = &outcome.text
	}
	return details
}

// fixTarget is the document a fix works on.
type fixTarget struct {
	uri, path, root, text string
}

// computeFix opens the document, gathers the code actions of the requested
// kind and applies their edits to the text.
func computeFix(
	ctx context.Context, c *client, server resolvedServer, target fixTarget, kind string,
) (fixOutcome, error) {
	if ctx.Err() != nil {
		return fixOutcome{}, abortedError(server)
	}
	if err := c.didOpen(target.uri, target.text, server.languageID(target.path)); err != nil {
		return fixOutcome{}, err
	}
	defer c.didClose(target.uri)
	diagnostics, err := c.diagnostics(ctx, target.uri)
	if err != nil {
		return fixOutcome{}, err
	}
	actions, err := c.codeActions(ctx, target.uri, target.text, diagnostics, kind)
	if err != nil {
		return fixOutcome{}, err
	}
	var outcome fixOutcome
	if outcome.resolved, err = c.resolveActions(ctx, actions); err != nil {
		return fixOutcome{}, err
	}
	outcome.applied = matchActionKind(outcome.resolved, kind)
	for _, action := range outcome.applied {
		outcome.edits = append(outcome.edits, collectEditsForURI(action.Edit, target.uri)...)
	}
	if hasConflictingEdits(target.text, outcome.edits) {
		return fixOutcome{}, modelError("%s LSP returned overlapping code-action edits for %s; "+
			"use a narrower action kind.", server.name, relativeTo(target.root, target.path))
	}
	outcome.text = applyEdits(target.text, outcome.edits)
	return outcome, nil
}

// matchActionKind keeps the actions whose kind is the requested kind or one
// of its dotted sub-kinds.
func matchActionKind(actions []codeAction, requested string) []codeAction {
	var matched []codeAction
	for _, action := range actions {
		if action.Kind == requested || (len(action.Kind) > len(requested) &&
			action.Kind[:len(requested)+1] == requested+".") {
			matched = append(matched, action)
		}
	}
	return matched
}

func infoOf(actions []codeAction) []actionInfo {
	infos := make([]actionInfo, len(actions))
	for i, action := range actions {
		infos[i] = actionInfo{Title: action.Title, Kind: action.Kind}
	}
	return infos
}
