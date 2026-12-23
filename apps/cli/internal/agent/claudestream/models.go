package claudestream

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

// listModelsGrace is how long a listing process may take to exit once its
// stdin is closed.
const listModelsGrace = 2 * time.Second

// listModelsArgs start a CLI that answers initialize and nothing else: it
// keeps no session, and runs none of the user's hooks, which would treat the
// listing as a session start.
var listModelsArgs = []string{
	"-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
	"--no-session-persistence", "--settings", `{"disableAllHooks":true}`,
}

// ListModelsOptions say which Claude Code to ask and how to run it.
type ListModelsOptions struct {
	Binary string
	Env    []string
	CWD    string
}

// ListModels asks the CLI which models it offers, as a session's menu lists
// them, without a session: it starts the CLI, sends initialize and stops it.
// No prompt is sent. The CLI's own default is left out: no model is the
// default.
func ListModels(ctx context.Context, opts ListModelsOptions) ([]Model, error) {
	proc, err := startProcess(spawn{
		Binary: opts.Binary, Args: listModelsArgs, Env: sessionEnv(opts.Env), CWD: opts.CWD,
	})
	if err != nil {
		return nil, err
	}
	proc.serve(processHandlers{line: func([]byte) {}, exited: func(error, string) {}})
	defer proc.close(listModelsGrace)
	ctx, cancel := context.WithTimeout(ctx, handshakeTimeout)
	defer cancel()
	reply, err := proc.request(ctx, map[string]any{"subtype": "initialize", "hooks": map[string]any{}})
	if err != nil {
		if tail := strings.TrimSpace(proc.stderr.String()); tail != "" {
			return nil, fmt.Errorf("list claude models: %w: %s", err, tail)
		}
		return nil, fmt.Errorf("list claude models: %w", err)
	}
	var init initReply
	if err := json.Unmarshal(reply, &init); err != nil {
		return nil, fmt.Errorf("read claude models: %w", err)
	}
	models := make([]Model, 0, len(init.Models))
	for _, model := range init.models() {
		if model.Value != defaultModel {
			models = append(models, model)
		}
	}
	return models, nil
}
