package provider

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
)

// ErrLoginUnsupported is returned by Login for a provider without a
// subscription (OAuth) sign-in.
var ErrLoginUnsupported = errors.New("ys providers: provider has no subscription sign-in")

// LoginNoticeKind is what a sign-in notice shows.
type LoginNoticeKind string

const (
	NoticeAuthURL    LoginNoticeKind = "auth_url"    // open URL to sign in
	NoticeDeviceCode LoginNoticeKind = "device_code" // enter UserCode at VerificationURI
	NoticeProgress   LoginNoticeKind = "progress"
	NoticeInfo       LoginNoticeKind = "info"
)

// LoginNotice is information a sign-in shows the user; it needs no answer.
type LoginNotice struct {
	Kind                      LoginNoticeKind
	URL, Instructions         string
	UserCode, VerificationURI string
	ExpiresInSeconds          float64
	Message                   string
	Links                     []LoginLink
}

// LoginLink is a link an info notice offers.
type LoginLink struct{ URL, Label string }

// LoginPromptKind is the input a sign-in prompt asks for.
type LoginPromptKind string

const (
	PromptSelect     LoginPromptKind = "select"      // answer with an option ID
	PromptManualCode LoginPromptKind = "manual_code" // a pasted code or redirect URL
	PromptText       LoginPromptKind = "text"
	PromptSecret     LoginPromptKind = "secret"
)

// LoginPrompt asks the user for input during a sign-in.
type LoginPrompt struct {
	Kind                 LoginPromptKind
	Message, Placeholder string
	Options              []LoginOption
}

// LoginOption is one choice of a select prompt.
type LoginOption struct{ ID, Label, Description string }

// LoginUI is the user side of a sign-in. Prompt blocks until the user answers
// or ctx ends; a browser callback that arrives first ends a manual-code
// prompt's ctx.
type LoginUI interface {
	Notify(LoginNotice)
	Prompt(ctx context.Context, prompt LoginPrompt) (string, error)
}

// SupportsLogin reports whether provider has a subscription sign-in.
func (s *Service) SupportsLogin(provider string) bool {
	_, ok := ai.GetOAuthProvider(strings.TrimSpace(provider))
	return ok
}

// Login runs provider's subscription sign-in and stores the credential it
// returns, like an API key. It returns once the sign-in finished, failed or
// ctx ended.
func (s *Service) Login(ctx context.Context, provider string, ui LoginUI) error {
	provider = strings.TrimSpace(provider)
	if _, ok := ai.GetOAuthProvider(provider); !ok {
		return fmt.Errorf("%w: %s", ErrLoginUnsupported, provider)
	}
	interaction := ai.AuthInteraction{
		Prompt: func(promptCtx context.Context, prompt ai.AuthPrompt) (string, error) {
			return ui.Prompt(promptCtx, loginPromptOf(prompt))
		},
		Notify: func(event ai.AuthEvent) {
			if notice, ok := loginNoticeOf(event); ok {
				ui.Notify(notice)
			}
		},
	}
	options := ai.LoginOptions{}
	if deviceID := s.deviceID; deviceID != "" {
		options.GetDeviceID = func() string { return deviceID }
	}
	if _, err := s.models.Login(ctx, provider, ai.CredentialOAuth, interaction, options); err != nil {
		return fmt.Errorf("sign in to %s: %w", provider, err)
	}
	return nil
}

func loginPromptOf(prompt ai.AuthPrompt) LoginPrompt {
	switch p := prompt.(type) {
	case ai.AuthSelectPrompt:
		options := make([]LoginOption, 0, len(p.Options))
		for _, option := range p.Options {
			options = append(options, LoginOption{ID: option.ID, Label: option.Label, Description: option.Description})
		}
		return LoginPrompt{Kind: PromptSelect, Message: p.Message, Options: options}
	case ai.AuthManualCodePrompt:
		return LoginPrompt{Kind: PromptManualCode, Message: p.Message, Placeholder: p.Placeholder}
	case ai.AuthSecretPrompt:
		return LoginPrompt{Kind: PromptSecret, Message: p.Message, Placeholder: p.Placeholder}
	case ai.AuthTextPrompt:
		return LoginPrompt{Kind: PromptText, Message: p.Message, Placeholder: p.Placeholder}
	default:
		return LoginPrompt{Kind: PromptText, Message: fmt.Sprint(prompt)}
	}
}

func loginNoticeOf(event ai.AuthEvent) (LoginNotice, bool) {
	switch e := event.(type) {
	case ai.AuthURLEvent:
		return LoginNotice{Kind: NoticeAuthURL, URL: e.URL, Instructions: e.Instructions}, true
	case ai.AuthDeviceCodeEvent:
		notice := LoginNotice{Kind: NoticeDeviceCode, UserCode: e.UserCode, VerificationURI: e.VerificationURI}
		if e.ExpiresInSeconds != nil {
			notice.ExpiresInSeconds = *e.ExpiresInSeconds
		}
		return notice, true
	case ai.AuthProgressEvent:
		return LoginNotice{Kind: NoticeProgress, Message: e.Message}, true
	case ai.AuthInfoEvent:
		links := make([]LoginLink, 0, len(e.Links))
		for _, link := range e.Links {
			links = append(links, LoginLink{URL: link.URL, Label: link.Label})
		}
		return LoginNotice{Kind: NoticeInfo, Message: e.Message, Links: links}, true
	default:
		return LoginNotice{}, false
	}
}
