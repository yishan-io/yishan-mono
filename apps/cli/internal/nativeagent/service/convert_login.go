package service

import (
	"yishan/apps/cli/internal/nativeagent/provider"
)

// toWireLoginNotice maps a host sign-in notice to its wire event.
func toWireLoginNotice(notice provider.LoginNotice) LoginEvent {
	switch notice.Kind {
	case provider.NoticeAuthURL:
		return LoginAuthURLEvent{URL: notice.URL, Instructions: notice.Instructions}
	case provider.NoticeDeviceCode:
		return LoginDeviceCodeEvent{
			UserCode:         notice.UserCode,
			VerificationURI:  notice.VerificationURI,
			ExpiresInSeconds: notice.ExpiresInSeconds,
		}
	case provider.NoticeProgress:
		return LoginProgressEvent{Message: notice.Message}
	default:
		links := make([]LoginLink, 0, len(notice.Links))
		for _, link := range notice.Links {
			links = append(links, LoginLink{URL: link.URL, Label: link.Label})
		}
		return LoginInfoEvent{Message: notice.Message, Links: links}
	}
}

// toWireLoginPrompt maps a host sign-in prompt to its wire event.
func toWireLoginPrompt(id string, prompt provider.LoginPrompt) LoginPromptEvent {
	options := make([]LoginOption, 0, len(prompt.Options))
	for _, option := range prompt.Options {
		options = append(options, LoginOption{ID: option.ID, Label: option.Label, Description: option.Description})
	}
	return LoginPromptEvent{
		PromptID:    id,
		Kind:        string(prompt.Kind),
		Message:     prompt.Message,
		Placeholder: prompt.Placeholder,
		Options:     options,
	}
}
