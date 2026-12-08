// Package providerobserver hands what a session's model provider answers to a
// daemon observer, such as subscription usage, which reads the rate-limit
// windows of ChatGPT (Codex) replies: from the response headers over HTTP, and
// from the codex.rate_limits event over the WebSocket, where a reply has no
// headers.
package providerobserver

import (
	"context"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// Observer receives provider answers. The provider waits for each call, so
// both must return quickly; a nil func observes nothing.
type Observer struct {
	// Headers receives the headers of each HTTP model response.
	Headers func(headers map[string]string)
	// StreamEvent receives each provider stream event, parsed from JSON,
	// before it is normalized. Every event comes here, text deltas included,
	// so it must drop the ones it does not want at once.
	StreamEvent func(data any)
}

// Empty reports whether the observer observes nothing.
func (o Observer) Empty() bool { return o.Headers == nil && o.StreamEvent == nil }

// Extension calls the observer's funcs for each model response and stream
// event; it registers only the handlers the observer has, so a session
// without a stream observer is not handed every event.
func Extension(observer Observer) extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "providerobserver",
		Hidden: true,
		Factory: func(api extension.API) error {
			if observer.Headers != nil {
				api.OnAfterProviderResponse(func(_ context.Context, event extension.AfterProviderResponseEvent) error {
					observer.Headers(event.Headers)
					return nil
				})
			}
			if observer.StreamEvent != nil {
				api.OnProviderStreamEvent(func(_ context.Context, event extension.ProviderStreamEvent) error {
					observer.StreamEvent(event.Data)
					return nil
				})
			}
			return nil
		},
	}
}
