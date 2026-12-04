package lsp

import (
	"bytes"
	"encoding/json"
)

type position struct {
	Line      int `json:"line"`
	Character int `json:"character"`
}

type lspRange struct {
	Start position `json:"start"`
	End   position `json:"end"`
}

type textEdit struct {
	Range   lspRange `json:"range"`
	NewText string   `json:"newText"`
}

// diagnostic is a server's diagnostic. It keeps the server's original JSON, so
// fields this package does not know are sent back in code-action requests and
// shown in the result unchanged.
type diagnostic struct {
	Range    lspRange
	Severity *int
	Code     json.RawMessage
	Source   string
	Message  string
	raw      json.RawMessage
}

type diagnosticFields struct {
	Range    lspRange        `json:"range"`
	Severity *int            `json:"severity"`
	Code     json.RawMessage `json:"code"`
	Source   string          `json:"source"`
	Message  string          `json:"message"`
}

// UnmarshalJSON reads a diagnostic and keeps its original JSON.
func (d *diagnostic) UnmarshalJSON(data []byte) error {
	var fields diagnosticFields
	if err := json.Unmarshal(data, &fields); err != nil {
		return err
	}
	*d = diagnostic{
		Range: fields.Range, Severity: fields.Severity, Code: fields.Code, Source: fields.Source,
		Message: fields.Message, raw: bytes.Clone(data),
	}
	return nil
}

// MarshalJSON writes the diagnostic as the server sent it.
func (d diagnostic) MarshalJSON() ([]byte, error) {
	if d.raw != nil {
		return d.raw, nil
	}
	return json.Marshal(diagnosticFields{
		Range: d.Range, Severity: d.Severity, Code: d.Code, Source: d.Source, Message: d.Message,
	})
}

// workspaceEdit is an LSP workspace edit in either representation.
type workspaceEdit struct {
	Changes         map[string][]textEdit `json:"changes"`
	DocumentChanges []documentChange      `json:"documentChanges"`
}

type documentChange struct {
	TextDocument *struct {
		URI string `json:"uri"`
	} `json:"textDocument"`
	Edits []textEdit `json:"edits"`
}

// codeAction is a server's code action; it keeps the original JSON so that a
// resolve request sends the action back untouched.
type codeAction struct {
	Title string
	Kind  string
	Edit  *workspaceEdit
	raw   json.RawMessage
}

// UnmarshalJSON reads a code action and keeps its original JSON.
func (a *codeAction) UnmarshalJSON(data []byte) error {
	var fields struct {
		Title string         `json:"title"`
		Kind  string         `json:"kind"`
		Edit  *workspaceEdit `json:"edit"`
	}
	if err := json.Unmarshal(data, &fields); err != nil {
		return err
	}
	*a = codeAction{Title: fields.Title, Kind: fields.Kind, Edit: fields.Edit, raw: bytes.Clone(data)}
	return nil
}

// actionInfo is the {title, kind} summary of an action in a tool result.
type actionInfo struct {
	Title string `json:"title"`
	Kind  string `json:"kind,omitempty"`
}

// diagnosticEntry is the diagnostics collected for one opened document.
type diagnosticEntry struct {
	Path        string       `json:"path"`
	URI         string       `json:"uri"`
	Diagnostics []diagnostic `json:"diagnostics"`
}

type summary struct {
	Files       int `json:"files"`
	Diagnostics int `json:"diagnostics"`
}

type commandDetails struct {
	Command string   `json:"command"`
	Args    []string `json:"args"`
}
