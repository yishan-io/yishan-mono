package browser

// The results the desktop returns, as in apps/desktop/src/shared/contracts/browserAgent.ts
// and desktopBridge/devtools.ts.

type tab struct {
	TabID string `json:"tabId"`
	URL   string `json:"url"`
	Title string `json:"title"`
	Shown bool   `json:"shown"`
}

type listResult struct {
	Tabs []tab `json:"tabs"`
}

type loadResult struct {
	tab
	Loading        bool   `json:"loading"`
	LoadError      string `json:"loadError,omitempty"`
	ConsoleErrors  int    `json:"consoleErrors"`
	FailedRequests int    `json:"failedRequests"`
}

type pageLoad struct {
	Index int    `json:"index"`
	URL   string `json:"url"`
}

type consoleEntry struct {
	Level  string `json:"level"`
	Source string `json:"source"`
	Text   string `json:"text"`
	URL    string `json:"url,omitempty"`
	Line   int    `json:"line,omitempty"`
	Column int    `json:"column,omitempty"`
	Stack  string `json:"stack,omitempty"`
}

type consoleResult struct {
	TabID   string         `json:"tabId"`
	Entries []consoleEntry `json:"entries"`
	Omitted int            `json:"omitted"`
	Load    pageLoad       `json:"load"`
}

type request struct {
	ID           string `json:"id"`
	Method       string `json:"method"`
	URL          string `json:"url"`
	ResourceType string `json:"resourceType,omitempty"`
	Status       int    `json:"status,omitempty"`
	StatusText   string `json:"statusText,omitempty"`
	MimeType     string `json:"mimeType,omitempty"`
	Failure      string `json:"failure,omitempty"`
	DurationMs   *int   `json:"durationMs,omitempty"`
}

type networkResult struct {
	TabID    string    `json:"tabId"`
	Requests []request `json:"requests"`
	Omitted  int       `json:"omitted"`
	Load     pageLoad  `json:"load"`
}

type bodyResult struct {
	TabID         string `json:"tabId"`
	Body          string `json:"body"`
	Base64Encoded bool   `json:"base64Encoded"`
	Truncated     bool   `json:"truncated"`
}

type snapshotResult struct {
	TabID     string `json:"tabId"`
	URL       string `json:"url"`
	Title     string `json:"title"`
	Text      string `json:"text"`
	Truncated bool   `json:"truncated"`
}

type evaluateResult struct {
	TabID     string `json:"tabId"`
	Value     string `json:"value"`
	Type      string `json:"type"`
	Truncated bool   `json:"truncated"`
}

type screenshotResult struct {
	TabID    string `json:"tabId"`
	Data     string `json:"data"`
	MimeType string `json:"mimeType"`
	Width    int    `json:"width"`
	Height   int    `json:"height"`
}
