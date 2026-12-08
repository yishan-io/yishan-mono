package provider

import (
	"errors"
	"testing"
)

func validEndpoint() Endpoint {
	return Endpoint{Name: "Acme", BaseURL: "https://llm.acme.test/v1", API: APIOpenAICompletions,
		Models: []EndpointModel{{ID: "gpt-x"}}}
}

func TestEndpointValidate(t *testing.T) {
	cases := []struct {
		name   string
		change func(*Endpoint)
		field  string
	}{
		{"valid", func(*Endpoint) {}, ""},
		{"missing name", func(e *Endpoint) { e.Name = "" }, "name"},
		{"not a URL", func(e *Endpoint) { e.BaseURL = "llm.acme.test" }, "baseUrl"},
		{"ftp URL", func(e *Endpoint) { e.BaseURL = "ftp://llm.acme.test" }, "baseUrl"},
		{"unknown api", func(e *Endpoint) { e.API = "google-generative-ai" }, "api"},
		{"bad header name", func(e *Endpoint) { e.Headers = map[string]string{"X Team": "a"} }, "headers"},
		{"no models", func(e *Endpoint) { e.Models = nil }, "models"},
		{"model without id", func(e *Endpoint) { e.Models = []EndpointModel{{Name: "x"}} }, "models"},
		{"duplicate model", func(e *Endpoint) { e.Models = []EndpointModel{{ID: "a"}, {ID: "a"}} }, "models"},
		{"negative limit", func(e *Endpoint) { e.Models = []EndpointModel{{ID: "a", MaxTokens: -1}} }, "models"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			endpoint := validEndpoint()
			tc.change(&endpoint)
			err := endpoint.validate()
			var invalid *InvalidEndpointError
			switch {
			case tc.field == "" && err != nil:
				t.Fatalf("validate() = %v, want nil", err)
			case tc.field != "" && (!errors.As(err, &invalid) || invalid.Field != tc.field):
				t.Fatalf("validate() = %v, want an InvalidEndpointError for %s", err, tc.field)
			}
		})
	}
}

func TestEndpointIDFromName(t *testing.T) {
	cases := map[string]string{
		"Acme LiteLLM":       "acme-litellm",
		"  Team / GW (prod)": "team-gw-prod",
		"Ünïcode":            "n-code",
		"!!!":                "",
	}
	for name, want := range cases {
		if got := endpointIDFromName(name); got != want {
			t.Errorf("endpointIDFromName(%q) = %q, want %q", name, got, want)
		}
	}
}
