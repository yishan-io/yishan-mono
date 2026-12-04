package index

const defaultSearchLimit = 20

const (
	// SourceMemory identifies .my-context Memory results.
	SourceMemory = "memory"
	// SourceTaskContext identifies Local Task Context document results.
	SourceTaskContext = "task_context"
)

// SearchResult is one search hit returned by SearchMemory.
type SearchResult struct {
	Path         string  `json:"path"`
	Snippet      string  `json:"snippet"`
	Score        float64 `json:"score"`
	Source       string  `json:"source,omitempty"`
	TaskID       string  `json:"taskId,omitempty"`
	TaskTitle    string  `json:"taskTitle,omitempty"`
	DocumentType string  `json:"documentType,omitempty"`
}

type SearchInput struct {
	Query     string
	ProjectID string
	Limit     int
}

func (db *DB) SearchMemory(input SearchInput) ([]SearchResult, error) {
	limit := input.Limit
	if limit <= 0 || limit > 100 {
		limit = defaultSearchLimit
	}

	return db.Search(input.Query, input.ProjectID, "", limit)
}
