// Package webfetch is the Yishan agent's web_fetch tool: it reads web pages
// as Markdown. Its input is the one the desktop's web_fetch card reads. It
// refuses addresses on this machine and on private networks, so that a page
// cannot steer the model into the user's local services.
package webfetch

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// ToolName is the tool's name.
const ToolName = "web_fetch"

const (
	maxPages = 5
	// maxResultBytes bounds the text of one result, shared by its pages.
	maxResultBytes = 50 * 1024
)

// schemas holds web_fetch's input schema.
//
//go:embed schemas/*.json
var schemas embed.FS

// Extension registers web_fetch. permit returns why a host, also one a page
// redirects to, may not be asked; nil permits every one.
func Extension(permit func(ctx context.Context, host string) error) extension.InlineExtension {
	f := newFetcher(isPublic)
	f.permit = permit
	return extension.NamedInlineExtension{
		Name:   "webfetch",
		Hidden: true,
		Factory: func(api extension.API) error {
			api.RegisterTool(definition(f))
			return nil
		},
	}
}

// Definitions lists the tool the extension registers, as a settings page
// shows it; it is not for running.
func Definitions() []extension.ToolDefinition { return []extension.ToolDefinition{definition(nil)} }

func definition(f *fetcher) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name:  ToolName,
		Label: "Web Fetch",
		Description: "Read web pages over http or https. An HTML page comes back as Markdown, other text as it " +
			"is. Pass url for one page or pages for up to 5. Addresses on this machine or on a private " +
			"network are refused.",
		PromptSnippet: "Read a web page as Markdown",
		PromptGuidelines: []string{
			"Use web_fetch, not curl in bash, to read a web page.",
			"web_fetch cannot reach localhost or private network addresses; check a local server with bash instead.",
		},
		Parameters: toolschema.Load(schemas, ToolName),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			return execute(ctx, f, raw)
		},
	}
}

type input struct {
	URL   string `json:"url"`
	Pages []struct {
		URL string `json:"url"`
	} `json:"pages"`
}

func (in input) urls() ([]string, error) {
	switch {
	case in.URL != "" && len(in.Pages) > 0:
		return nil, errors.New("pass url or pages, not both")
	case in.URL != "":
		return []string{in.URL}, nil
	case len(in.Pages) == 0:
		return nil, errors.New("url or pages is required")
	case len(in.Pages) > maxPages:
		return nil, fmt.Errorf("at most %d pages per call", maxPages)
	}
	urls := make([]string, 0, len(in.Pages))
	for _, p := range in.Pages {
		if strings.TrimSpace(p.URL) == "" {
			return nil, errors.New("every page needs a url")
		}
		urls = append(urls, p.URL)
	}
	return urls, nil
}

func execute(ctx context.Context, f *fetcher, raw json.RawMessage) (extension.AgentToolResult, error) {
	var in input
	if err := json.Unmarshal(raw, &in); err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("web_fetch: decode params: %w", err)
	}
	urls, err := in.urls()
	if err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("web_fetch: %w", err)
	}
	if len(urls) == 1 {
		text, report, err := f.fetch(ctx, urls[0])
		if err != nil {
			return extension.AgentToolResult{}, fmt.Errorf("web_fetch %s: %w", urls[0], err)
		}
		text = fitPage(text, maxResultBytes, &report)
		return result(text, []page{report}), nil
	}
	return fetchPages(ctx, f, urls)
}

// fetchPages reads several pages; it fails only when none could be read.
func fetchPages(ctx context.Context, f *fetcher, urls []string) (extension.AgentToolResult, error) {
	parts := make([]string, 0, len(urls))
	reports := make([]page, 0, len(urls))
	var failures []error
	for _, url := range urls {
		text, report, err := f.fetch(ctx, url)
		if err != nil {
			report.Error = err.Error()
			failures = append(failures, fmt.Errorf("%s: %w", url, err))
			text = "Error: " + err.Error()
		}
		text = fitPage(text, maxResultBytes/len(urls), &report)
		parts = append(parts, "## "+url+"\n\n"+text)
		reports = append(reports, report)
	}
	if len(failures) == len(urls) {
		return extension.AgentToolResult{}, fmt.Errorf("web_fetch: %w", errors.Join(failures...))
	}
	return result(strings.Join(parts, "\n\n"), reports), nil
}

// fitPage cuts text to limit bytes, on a character boundary, and says so.
func fitPage(text string, limit int, report *page) string {
	if len(text) <= limit {
		if report.Truncated {
			text += "\n\n[The page was longer than " + fmt.Sprint(maxBodyBytes>>20) + " MB; the rest was not read.]"
		}
		return text
	}
	for limit > 0 && text[limit]&0xC0 == 0x80 {
		limit--
	}
	report.Truncated = true
	return text[:limit] + "\n\n[Truncated: the page is longer than this result can hold.]"
}

func result(text string, pages []page) extension.AgentToolResult {
	return extension.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		Details: map[string]any{"pages": pages},
	}
}
