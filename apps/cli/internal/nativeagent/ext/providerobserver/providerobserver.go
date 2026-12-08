// Package responseheaders hands the headers of every model response a session
// receives to a daemon observer, such as subscription usage, which reads the
// rate-limit windows a ChatGPT response carries.
package responseheaders

import (
	"context"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// Observer receives a response's headers. The provider waits for it before
// it reads the response, so it must return quickly.
type Observer func(headers map[string]string)

// Extension calls observe with the headers of each model response.
func Extension(observe Observer) extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "responseheaders",
		Hidden: true,
		Factory: func(api extension.API) error {
			api.OnAfterProviderResponse(func(_ context.Context, event extension.AfterProviderResponseEvent) error {
				observe(event.Headers)
				return nil
			})
			return nil
		},
	}
}
