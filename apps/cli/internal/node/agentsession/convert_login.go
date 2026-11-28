package agentsession

import (
	"yishan/apps/cli/internal/nativeagent/host"
	"yishan/apps/cli/internal/rpc"
)

// toWireLoginNotice maps a host sign-in notice to its wire event.
func toWireLoginNotice(notice host.LoginNotice) rpc.LoginEvent {
	switch notice.Kind {
	case host.NoticeAuthURL:
		return rpc.LoginAuthURLEvent{URL: notice.URL, Instructions: notice.Instructions}
	case host.NoticeDeviceCode:
		return rpc.LoginDeviceCodeEvent{UserCode: notice.UserCode, VerificationURI: notice.VerificationURI, ExpiresInSeconds: notice.ExpiresInSeconds}
	case host.NoticeProgress:
		return rpc.LoginProgressEvent{Message: notice.Message}
	default:
		links := make([]rpc.LoginLink, 0, len(notice.Links))
		for _, link := range notice.Links {
			links = append(links, rpc.LoginLink{URL: link.URL, Label: link.Label})
		}
		return rpc.LoginInfoEvent{Message: notice.Message, Links: links}
	}
}

// toWireLoginPrompt maps a host sign-in prompt to its wire event.
func toWireLoginPrompt(id string, prompt host.LoginPrompt) rpc.LoginPromptEvent {
	options := make([]rpc.LoginOption, 0, len(prompt.Options))
	for _, option := range prompt.Options {
		options = append(options, rpc.LoginOption{ID: option.ID, Label: option.Label, Description: option.Description})
	}
	return rpc.LoginPromptEvent{PromptID: id, Kind: string(prompt.Kind), Message: prompt.Message, Placeholder: prompt.Placeholder, Options: options}
}
