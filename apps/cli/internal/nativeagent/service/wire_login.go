package service

import (
	"encoding/json"
)

// Subscription (OAuth) sign-in of the Yishan agent's providers. A sign-in
// belongs to the connection that started it: its events go to that
// connection only, and closing the connection cancels it.
const (
	MethodAgentSessionLogin        = "agentSession.login"
	MethodAgentSessionRespondLogin = "agentSession.respondLogin"
	MethodAgentSessionCancelLogin  = "agentSession.cancelLogin"
	// MethodAgentSessionMcpLogin signs in to an MCP server with OAuth; it
	// reports like a provider's sign-in and is answered and cancelled alike.
	MethodAgentSessionMcpLogin  = "agentSession.mcpLogin"
	MethodAgentSessionMcpLogout = "agentSession.mcpLogout"

	// AgentLoginEventTopic is the frontend event topic of sign-in events.
	AgentLoginEventTopic = "agent.login.event"
)

const (
	// ReasonLoginUnsupported: the provider has no subscription sign-in.
	ReasonLoginUnsupported AgentSessionErrorReason = "LOGIN_UNSUPPORTED"
	// ReasonLoginInProgress: the provider already has a sign-in running.
	ReasonLoginInProgress AgentSessionErrorReason = "LOGIN_IN_PROGRESS"
	// ReasonLoginNotFound: no running sign-in or prompt has that id.
	ReasonLoginNotFound AgentSessionErrorReason = "LOGIN_NOT_FOUND"
	// ReasonMcpServerNotFound: no MCP server of the folder has that name.
	ReasonMcpServerNotFound AgentSessionErrorReason = "MCP_SERVER_NOT_FOUND"
	// ReasonMcpNoOAuth: the MCP server does not sign in with OAuth.
	ReasonMcpNoOAuth AgentSessionErrorReason = "MCP_NO_OAUTH"
	// ReasonMcpNotApproved: the project's MCP server waits for approval.
	ReasonMcpNotApproved AgentSessionErrorReason = "MCP_NOT_APPROVED"
)

type (
	AgentSessionLoginParams struct {
		Provider string `json:"provider"`
	}
	AgentSessionLoginResult struct {
		LoginID string `json:"loginId"`
	}
	// AgentSessionRespondLoginParams answers one prompt: Value is an option id
	// for a select prompt, else the text entered.
	AgentSessionRespondLoginParams struct {
		LoginID   string `json:"loginId"`
		PromptID  string `json:"promptId"`
		Value     string `json:"value,omitempty"`
		Cancelled bool   `json:"cancelled,omitempty"`
	}
	AgentSessionCancelLoginParams struct {
		LoginID string `json:"loginId"`
	}
	// AgentSessionMcpServerParams names an MCP server as a session in CWD
	// sees it; without CWD only the user's servers count.
	AgentSessionMcpServerParams struct {
		Server string `json:"server"`
		CWD    string `json:"cwd,omitempty"`
	}
	AgentSessionMcpLogoutResult struct {
		// SignedOut is whether a sign-in was stored.
		SignedOut bool `json:"signedOut"`
	}
)

// LoginEventEnvelope is the payload of an agent.login.event notification.
// Provider names the provider signed in to; McpServer instead names the MCP
// server, and Provider is then empty.
type LoginEventEnvelope struct {
	LoginID   string     `json:"loginId"`
	Provider  string     `json:"provider"`
	McpServer string     `json:"mcpServer,omitempty"`
	Event     LoginEvent `json:"event"`
}

// LoginEvent is one sign-in event, encoded with its own "type".
type LoginEvent interface{ LoginEventType() string }

type (
	LoginAuthURLEvent struct {
		URL          string `json:"url"`
		Instructions string `json:"instructions,omitempty"`
	}
	LoginDeviceCodeEvent struct {
		UserCode         string  `json:"userCode"`
		VerificationURI  string  `json:"verificationUri"`
		ExpiresInSeconds float64 `json:"expiresInSeconds,omitempty"`
	}
	LoginProgressEvent struct {
		Message string `json:"message"`
	}
	LoginInfoEvent struct {
		Message string      `json:"message"`
		Links   []LoginLink `json:"links,omitempty"`
	}
	// LoginPromptEvent asks for input; Kind is "select", "manual_code",
	// "text" or "secret". Answer it with agentSession.respondLogin.
	LoginPromptEvent struct {
		PromptID    string        `json:"promptId"`
		Kind        string        `json:"kind"`
		Message     string        `json:"message"`
		Placeholder string        `json:"placeholder,omitempty"`
		Options     []LoginOption `json:"options,omitempty"`
	}
	// LoginPromptEndEvent withdraws a prompt that is no longer needed, e.g. a
	// manual-code prompt once the browser callback arrived.
	LoginPromptEndEvent struct {
		PromptID string `json:"promptId"`
	}
	LoginDoneEvent struct{}
	// LoginFailedEvent's Reason is "cancelled", "timeout" or "failed".
	LoginFailedEvent struct {
		Reason  string `json:"reason"`
		Message string `json:"message,omitempty"`
	}
)

// LoginLink is a link an info event offers.
type LoginLink struct {
	URL   string `json:"url"`
	Label string `json:"label,omitempty"`
}

// LoginOption is one choice of a select prompt.
type LoginOption struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
}

func (LoginAuthURLEvent) LoginEventType() string    { return "auth_url" }
func (LoginDeviceCodeEvent) LoginEventType() string { return "device_code" }
func (LoginProgressEvent) LoginEventType() string   { return "progress" }
func (LoginInfoEvent) LoginEventType() string       { return "info" }
func (LoginPromptEvent) LoginEventType() string     { return "prompt" }
func (LoginPromptEndEvent) LoginEventType() string  { return "prompt_end" }
func (LoginDoneEvent) LoginEventType() string       { return "done" }
func (LoginFailedEvent) LoginEventType() string     { return "failed" }

// MarshalJSON writes the event with its "type" first.
func (e LoginEventEnvelope) MarshalJSON() ([]byte, error) {
	event, err := marshalTagged("type", e.Event.LoginEventType(), e.Event)
	if err != nil {
		return nil, err
	}
	type plain struct {
		LoginID   string          `json:"loginId"`
		Provider  string          `json:"provider"`
		McpServer string          `json:"mcpServer,omitempty"`
		Event     json.RawMessage `json:"event"`
	}
	return json.Marshal(plain{LoginID: e.LoginID, Provider: e.Provider, McpServer: e.McpServer, Event: event})
}
