package localtask

import (
	"context"
	"encoding/json"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/rpc"
)

// TemplatesResult is the response payload for localTask.getTemplates.
type TemplatesResult struct {
	Templates      []Template `json:"templates"`
	AgentDefaultID string     `json:"agentDefaultId"`
}

// SetTemplatesParams replaces the full custom template collection.
type SetTemplatesParams struct {
	Templates      []Template `json:"templates"`
	AgentDefaultID string     `json:"agentDefaultId"`
}

// CreateParams contains Local Task creation metadata.
type CreateParams struct {
	// ID is a caller-generated idempotency key and the stable local task ID.
	ID          string   `json:"id,omitempty"`
	ProjectID   *string  `json:"projectId,omitempty"`
	Title       string   `json:"title"`
	Description string   `json:"description,omitempty"`
	Priority    Priority `json:"priority,omitempty"`
	// ExternalURL optionally points at the issue the task came from (http or https).
	ExternalURL string   `json:"externalUrl,omitempty"`
	Tags        []string `json:"tags,omitempty"`
	TagRefs     []TagRef `json:"tagRefs,omitempty"`
}

// IDParams identifies one Local Task.
type IDParams struct {
	ID string `json:"id"`
}

// ListProjectionParams contains Task Hub filters for the display-ready list projection.
type ListProjectionParams struct {
	ListParams
	Query  string `json:"query,omitempty"`
	Offset int    `json:"offset,omitempty"`
	Limit  int    `json:"limit,omitempty"`
}

// ListParams contains optional Local Task filters.
type ListParams struct {
	ProjectID *string `json:"projectId,omitempty"`
	// Status matches any of up to four statuses.
	Status      []Status  `json:"status,omitempty"`
	Priority    *Priority `json:"priority,omitempty"`
	WorkspaceID *string   `json:"workspaceId,omitempty"`
	Tags        []string  `json:"tags,omitempty"`
	TagIDs      []string  `json:"tagIds,omitempty"`
}

// UpdateTagColorParams changes a global Local Task tag catalog color.
// Color is the canonical uppercase #RRGGBB hex value, or null to clear.
type UpdateTagColorParams struct {
	ID           string  `json:"id,omitempty"`
	Tag          string  `json:"tag,omitempty"`
	Key          string  `json:"key,omitempty"`
	Color        *string `json:"color"`
	wirePresence *tagColorPresence
}

type tagColorPresence struct {
	color       bool
	selectors   int
	customColor bool
}

// UnmarshalJSON retains field presence so null color differs from missing color.
func (params *UpdateTagColorParams) UnmarshalJSON(payload []byte) error {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(payload, &fields); err != nil {
		return err
	}
	presence := &tagColorPresence{}
	_, presence.color = fields["color"]
	_, presence.customColor = fields["customColor"]
	for _, selector := range []string{"id", "tag", "key"} {
		if _, exists := fields[selector]; exists {
			presence.selectors++
		}
	}
	*params = UpdateTagColorParams{wirePresence: presence}
	// Preserve the old handler's presence-error precedence over value decoding.
	// The service returns the specific RPC error instead of DecodeParams masking it.
	if params.ValidateWire() != nil {
		return nil
	}
	type plain UpdateTagColorParams
	var decoded plain
	if err := json.Unmarshal(payload, &decoded); err != nil {
		return err
	}
	*params = UpdateTagColorParams(decoded)
	params.wirePresence = presence
	return nil
}

// ValidateWire checks the JSON-specific field-presence rules after decoding.
// Programmatic callers still use the service's value validation.
func (params UpdateTagColorParams) ValidateWire() error {
	if params.wirePresence == nil {
		return nil
	}
	if !params.wirePresence.color {
		return apperror.New(apperror.InvalidParams, "missing color")
	}
	if params.wirePresence.selectors != 1 {
		return apperror.New(apperror.InvalidParams, "exactly one tag selector is required")
	}
	if params.wirePresence.customColor {
		return apperror.New(apperror.InvalidParams, "customColor is not a valid parameter; use color")
	}
	return nil
}

// CreateTagParams creates one Local Task tag by display name.
type CreateTagParams struct {
	Name string `json:"name"`
}

// RenameTagParams changes one stable Local Task tag ID's display name.
type RenameTagParams struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// DeleteTagParams identifies one stable Local Task tag ID to remove.
type DeleteTagParams struct {
	ID string `json:"id"`
}

// RenameTagResult reports the canonical tag and a source ID removed by a merge.
type RenameTagResult struct {
	Tag          Tag     `json:"tag"`
	RemovedTagID *string `json:"removedTagId,omitempty"`
}

// DeleteTagResult identifies the stable Local Task tag ID that was deleted.
type DeleteTagResult struct {
	DeletedTagID string `json:"deletedTagId"`
}

// UpdateParams contains mutable Local Task metadata.
type UpdateParams struct {
	ID          string    `json:"id"`
	Title       *string   `json:"title,omitempty"`
	Description *string   `json:"description,omitempty"`
	Status      *Status   `json:"status,omitempty"`
	Priority    *Priority `json:"priority,omitempty"`
	// ExternalURL replaces the source link; an empty string clears it.
	ExternalURL *string   `json:"externalUrl,omitempty"`
	Tags        *[]string `json:"tags,omitempty"`
	TagRefs     *[]TagRef `json:"tagRefs,omitempty"`
}

// SearchParams contains a metadata search and optional filters.
type SearchParams struct {
	Query string `json:"query"`
	ListParams
}

// LinkWorkspaceParams creates a workspace link.
type LinkWorkspaceParams struct {
	TaskID      string `json:"taskId"`
	WorkspaceID string `json:"workspaceId"`
}

// LinkIDParams identifies one workspace link.
type LinkIDParams struct {
	LinkID string `json:"linkId"`
}

// UpdateLinkStatusParams changes a workspace link lifecycle status.
type UpdateLinkStatusParams struct {
	LinkID string `json:"linkId"`
	Status Status `json:"status"`
}

// WorkspaceIDParams identifies one local workspace.
type WorkspaceIDParams struct {
	WorkspaceID string `json:"workspaceId"`
}

// ReadDocumentParams identifies one Task Context document to read.
type ReadDocumentParams struct {
	ID       string `json:"id"`
	Document string `json:"document"`
}

// WriteDocumentParams replaces one Task Context document body.
type WriteDocumentParams struct {
	ID       string `json:"id"`
	Document string `json:"document"`
	Content  string `json:"content"`
}

// AppendNoteParams appends content to a Task Context notes document.
type AppendNoteParams struct {
	ID      string `json:"id"`
	Content string `json:"content"`
}

// FinishParams stores the outcome document, then marks the task done.
type FinishParams struct {
	ID      string `json:"id"`
	Outcome string `json:"outcome"`
}

// DocumentResult is the body of one Task Context document.
type DocumentResult struct {
	ID       string `json:"id"`
	Document string `json:"document"`
	Content  string `json:"content"`
}

// DocumentWriteResult confirms one Task Context document mutation.
type DocumentWriteResult struct {
	ID       string `json:"id"`
	Document string `json:"document"`
}

// FinishResult reports the task state persisted by a finish request.
type FinishResult struct {
	ID     string `json:"id"`
	Status Status `json:"status"`
}

// Register binds the Local Task methods to their typed implementations. The
// phone reads tasks through the relay, so only the read methods allow remote
// callers; every write stays local.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodLocalTaskCreate, s.Create)
	rpc.Register(router, rpc.MethodLocalTaskGet, s.Get, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodLocalTaskGetDetails, s.GetDetails, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodLocalTaskGetContextDetails, s.GetContextDetails)
	rpc.Register(router, rpc.MethodLocalTaskGetTemplates, s.GetTaskTemplates)
	rpc.Register(router, rpc.MethodLocalTaskSetTemplates, s.SetTaskTemplates)
	rpc.Register(router, rpc.MethodLocalTaskList, s.List, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodLocalTaskListProjection, s.ListProjection, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodLocalTaskListTags, func(ctx context.Context, _ struct{}) ([]string, error) {
		return s.ListTags(ctx)
	})
	rpc.Register(
		router,
		rpc.MethodLocalTaskListTagCatalog,
		func(ctx context.Context, _ struct{}) ([]Tag, error) {
			return s.deps.TaskStore.ListTags(ctx)
		},
	)
	rpc.Register(router, rpc.MethodLocalTaskUpdateTagColor, s.UpdateTagColor)
	rpc.Register(router, rpc.MethodLocalTaskCreateTag, s.CreateTag)
	rpc.Register(router, rpc.MethodLocalTaskRenameTag, s.RenameTag)
	rpc.Register(router, rpc.MethodLocalTaskDeleteTag, s.DeleteTag)
	rpc.Register(router, rpc.MethodLocalTaskUpdate, s.Update)
	rpc.Register(router, rpc.MethodLocalTaskSearch, s.Search)
	rpc.Register(router, rpc.MethodLocalTaskLinkWorkspace, s.LinkWorkspace)
	rpc.Register(router, rpc.MethodLocalTaskUnlinkWorkspace, s.UnlinkWorkspace)
	rpc.Register(router, rpc.MethodLocalTaskUpdateWorkspaceLinkStatus, s.UpdateWorkspaceLinkStatus)
	rpc.Register(router, rpc.MethodLocalTaskListWorkspaceLinks, s.ListWorkspaceLinks)
	rpc.Register(router, rpc.MethodLocalTaskListTaskLinks, s.ListTaskLinks)
	rpc.Register(router, rpc.MethodLocalTaskReadDocument, s.ReadDocument, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodLocalTaskWriteDocument, s.WriteDocument)
	rpc.Register(router, rpc.MethodLocalTaskAppendNote, s.AppendNote)
	rpc.Register(router, rpc.MethodLocalTaskFinish, s.Finish)
}
