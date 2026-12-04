package codegraph

import (
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// callTimeout bounds one call, from starting codegraph to its answer.
const callTimeout = 30 * time.Second

// MCPCaller runs each call in a short-lived `codegraph serve --mcp`.
type MCPCaller struct{}

// Available reports whether the codegraph CLI is installed. It is checked for
// every session, so installing CodeGraph needs no daemon restart.
func (MCPCaller) Available() bool {
	_, err := exec.LookPath("codegraph")
	return err == nil
}

// Call starts codegraph for projectPath, calls tool and stops codegraph.
func (MCPCaller) Call(ctx context.Context, projectPath, tool string, arguments map[string]any) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()
	command := exec.CommandContext(ctx, "codegraph", "serve", "--mcp", "--path", projectPath)
	command.Dir = projectPath
	client := mcp.NewClient(&mcp.Implementation{Name: "yishan-agent", Version: "1"}, nil)
	session, err := client.Connect(ctx, &mcp.CommandTransport{Command: command, TerminateDuration: time.Second}, nil)
	if err != nil {
		return "", describe(ctx, fmt.Errorf("start CodeGraph: %w", err))
	}
	defer session.Close()
	result, err := session.CallTool(ctx, &mcp.CallToolParams{Name: tool, Arguments: arguments})
	if err != nil {
		return "", describe(ctx, fmt.Errorf("CodeGraph MCP call: %w", err))
	}
	return resultText(result)
}

func resultText(result *mcp.CallToolResult) (string, error) {
	parts := make([]string, 0, len(result.Content))
	for _, content := range result.Content {
		text, ok := content.(*mcp.TextContent)
		if !ok {
			return "", errors.New("MCP tool returned unsupported content")
		}
		parts = append(parts, text.Text)
	}
	text := strings.Join(parts, "\n")
	if result.IsError {
		if text == "" {
			text = "no diagnostic text"
		}
		return "", errors.New("MCP tool error: " + text)
	}
	if text == "" {
		return "", errors.New("MCP tool returned no text content")
	}
	return text, nil
}

func describe(ctx context.Context, err error) error {
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		return errors.New("CodeGraph MCP session timed out")
	}
	return err
}
